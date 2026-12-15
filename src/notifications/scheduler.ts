import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { pad2 } from '../logic/dates';
import { planAll } from '../logic/nudges';
import type { Store } from '../types';
import {
  ALARM_SOFT_CHANNEL_ID,
  ALARM_SOUND_FILE,
  NUDGES_CHANNEL_ID,
  REMINDERS_CHANNEL_ID,
  ensureNotificationChannels,
  getPermissionStatus,
} from './permission';

function extractTriggerDate(trigger: unknown): Date | null {
  if (trigger instanceof Date) {
    return Number.isNaN(trigger.getTime()) ? null : trigger;
  }
  if (typeof trigger === 'number' && Number.isFinite(trigger)) {
    return new Date(trigger);
  }
  if (!trigger || typeof trigger !== 'object') {
    return null;
  }
  const obj = trigger as Record<string, unknown>;
  const raw = obj.value ?? obj.date ?? obj.timestamp;
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return new Date(raw);
  }
  if (typeof raw === 'string' && raw.length > 0) {
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

// Suppress system banners while the app is in the foreground; the app shows
// its own in-app banner + confirm sound for habit reminders (and ignores nudges).
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: false,
    shouldShowList: false,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

const IMMINENT_WINDOW_MS = 30_000;
const MAX_SYNC_PROBLEMS = 20;

let syncQueue: Promise<void> = Promise.resolve();
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

let lastSyncAt: Date | null = null;
let lastPlannedCount = 0;
let lastScheduledCount = 0;
const syncProblems: SyncProblemEntry[] = [];

function recordSyncProblem(now: Date, message: string): void {
  const time = `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
  syncProblems.push({ time, message });
  if (syncProblems.length > MAX_SYNC_PROBLEMS) {
    syncProblems.splice(0, syncProblems.length - MAX_SYNC_PROBLEMS);
  }
}

export interface SyncProblemEntry {
  time: string;
  message: string;
}

export interface SyncDiagnosticsSnapshot {
  lastSyncAt: Date | null;
  lastPlannedCount: number;
  lastScheduledCount: number;
  syncProblems: readonly SyncProblemEntry[];
}

/** Return in-memory metadata and problems from the most recent notification syncs. */
export function getSyncDiagnostics(): SyncDiagnosticsSnapshot {
  return {
    lastSyncAt,
    lastPlannedCount,
    lastScheduledCount,
    syncProblems: [...syncProblems],
  };
}

async function runSync(store: Store, nudgesEnabled: boolean, now: Date): Promise<void> {
  try {
    const status = await getPermissionStatus();
    if (status !== 'granted') {
      await Notifications.cancelAllScheduledNotificationsAsync();
      lastSyncAt = now;
      lastPlannedCount = 0;
      lastScheduledCount = 0;
      return;
    }

    await ensureNotificationChannels();

    const nowMs = now.getTime();
    const minFireMs = nowMs + IMMINENT_WINDOW_MS;

    // Preserve any already-scheduled notification due within the next 30 seconds
    // so a re-sync never drops it or causes an early re-schedule.
    const existing = await Notifications.getAllScheduledNotificationsAsync();
    const imminentIds = new Set<string>();
    for (const req of existing) {
      const triggerDate = extractTriggerDate(req.trigger);
      const triggerMs = triggerDate?.getTime();
      if (triggerMs !== undefined && triggerMs > nowMs && triggerMs <= minFireMs) {
        imminentIds.add(req.identifier);
      } else {
        await Notifications.cancelScheduledNotificationAsync(req.identifier);
      }
    }

    const items = planAll(store, now, nudgesEnabled).filter(
      (item) => item.fireAt.getTime() > minFireMs && !imminentIds.has(item.id)
    );

    for (const item of items) {
      const isAlarm = item.kind === 'alarm';
      const channelId = isAlarm
        ? (item.channelId ?? ALARM_SOFT_CHANNEL_ID)
        : item.kind === 'nudge'
          ? NUDGES_CHANNEL_ID
          : REMINDERS_CHANNEL_ID;
      await Notifications.scheduleNotificationAsync({
        identifier: item.id,
        content: {
          title: item.title,
          body: item.body,
          sound: isAlarm ? ALARM_SOUND_FILE : 'default',
          data: {
            kind: item.kind,
            habitId: item.habitId,
            channelId,
          },
          ...(Platform.OS === 'android' ? { channelId } : {}),
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: item.fireAt,
        },
      });
    }

    const expectedCount = items.length + imminentIds.size;
    const scheduledAfter = await Notifications.getAllScheduledNotificationsAsync();
    lastSyncAt = now;
    lastPlannedCount = expectedCount;
    lastScheduledCount = scheduledAfter.length;

    if (scheduledAfter.length !== expectedCount) {
      recordSyncProblem(
        now,
        `Scheduled count (${scheduledAfter.length}) differs from planned (${expectedCount}).`
      );
    }
  } catch (err) {
    recordSyncProblem(now, err instanceof Error ? err.message : 'Sync failed');
    console.warn('[notifications] Failed to sync notifications:', err);
  }
}

/**
 * Serialised sync: cancels all scheduled notifications and schedules the next
 * batch (up to 44 habit reminders + up to 16 nudges, 60 total) if permission is granted.
 */
export function syncNotifications(
  store: Store,
  nudgesEnabled = true,
  now: Date = new Date()
): Promise<void> {
  syncQueue = syncQueue.then(() => runSync(store, nudgesEnabled, now));
  return syncQueue;
}

/** Debounce a burst of store changes into a single notification sync (~500 ms). */
export function scheduleNotificationSync(
  store: Store,
  nudgesEnabled = true,
  delayMs = 500
): void {
  if (debounceTimer !== null) {
    clearTimeout(debounceTimer);
  }
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void syncNotifications(store, nudgesEnabled, new Date());
  }, delayMs);
}
