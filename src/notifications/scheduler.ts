import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { pad2 } from '../logic/dates';
import { planAll, type NudgePlanConfig, type PlannedItem } from '../logic/nudges';
import type { Store } from '../types';
import {
  ALARM_SOFT_CHANNEL_ID,
  ALARM_SOUND_FILE,
  NOTIFICATION_CATEGORY_ALARM,
  NOTIFICATION_CATEGORY_HABIT,
  NOTIFICATION_CATEGORY_NUDGE,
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

function channelIdForItem(item: PlannedItem): string {
  if (item.kind === 'alarm') {
    return item.channelId ?? ALARM_SOFT_CHANNEL_ID;
  }
  return item.kind === 'nudge' ? NUDGES_CHANNEL_ID : REMINDERS_CHANNEL_ID;
}

function threadIdForItem(item: PlannedItem): string {
  if (item.kind === 'alarm') return 'punchout-alarms';
  if (item.kind === 'nudge') return 'punchout-nudges';
  return 'punchout-habits';
}

function categoryIdForItem(item: PlannedItem): string {
  if (item.kind === 'alarm') return NOTIFICATION_CATEGORY_ALARM;
  if (item.kind === 'nudge') {
    return item.habitId ? NOTIFICATION_CATEGORY_HABIT : NOTIFICATION_CATEGORY_NUDGE;
  }
  return NOTIFICATION_CATEGORY_HABIT;
}

function isMatchingScheduledRequest(
  req: Notifications.NotificationRequest,
  triggerMs: number | undefined,
  desired: PlannedItem
): boolean {
  if (triggerMs === undefined || triggerMs !== desired.fireAt.getTime()) {
    return false;
  }
  if (req.content.title !== desired.title || req.content.body !== desired.body) {
    return false;
  }
  const data = req.content.data as Record<string, unknown> | undefined;
  if (!data) return false;
  return (
    data.kind === desired.kind &&
    data.habitId === desired.habitId &&
    data.channelId === channelIdForItem(desired)
  );
}

async function runSync(
  store: Store,
  nudgesConfig: boolean | NudgePlanConfig,
  now: Date
): Promise<void> {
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

    const planned = planAll(store, now, nudgesConfig).filter(
      (item) => item.fireAt.getTime() > minFireMs
    );
    const desiredById = new Map<string, PlannedItem>();
    for (const item of planned) {
      desiredById.set(item.id, item);
    }

    // Preserve imminent notifications (due within 30s) and unchanged scheduled items
    // so re-syncs only cancel removed/modified items and schedule new/modified ones.
    const existing = await Notifications.getAllScheduledNotificationsAsync();
    const imminentIds = new Set<string>();
    const keptIds = new Set<string>();
    const toCancelIds: string[] = [];

    for (const req of existing) {
      const triggerDate = extractTriggerDate(req.trigger);
      const triggerMs = triggerDate?.getTime();
      if (triggerMs !== undefined && triggerMs > nowMs && triggerMs <= minFireMs) {
        imminentIds.add(req.identifier);
        continue;
      }

      const desired = desiredById.get(req.identifier);
      if (desired && isMatchingScheduledRequest(req, triggerMs, desired)) {
        keptIds.add(req.identifier);
        continue;
      }

      toCancelIds.push(req.identifier);
    }

    const SYNC_BATCH_SIZE = 10;
    for (let i = 0; i < toCancelIds.length; i += SYNC_BATCH_SIZE) {
      await Promise.all(
        toCancelIds
          .slice(i, i + SYNC_BATCH_SIZE)
          .map((id) => Notifications.cancelScheduledNotificationAsync(id))
      );
    }

    const toSchedule = planned.filter(
      (item) => !imminentIds.has(item.id) && !keptIds.has(item.id)
    );

    for (let i = 0; i < toSchedule.length; i += SYNC_BATCH_SIZE) {
      await Promise.all(
        toSchedule.slice(i, i + SYNC_BATCH_SIZE).map((item) => {
          const isAlarm = item.kind === 'alarm';
          const channelId = channelIdForItem(item);
          return Notifications.scheduleNotificationAsync({
            identifier: item.id,
            content: {
              title: item.title,
              body: item.body,
              sound: isAlarm ? ALARM_SOUND_FILE : 'default',
              categoryIdentifier: categoryIdForItem(item),
              threadIdentifier: threadIdForItem(item),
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
        })
      );
    }

    const expectedCount = imminentIds.size + keptIds.size + toSchedule.length;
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
 * Schedule a one-off test notification `delaySeconds` from now so users can
 * verify OS delivery, sound, and vibration from Troubleshooting.
 */
export async function scheduleTestNotification(
  delaySeconds = 5
): Promise<{ ok: boolean; reason?: 'permission_denied' | 'failed' }> {
  try {
    const status = await getPermissionStatus();
    if (status !== 'granted') {
      return { ok: false, reason: 'permission_denied' };
    }
    await ensureNotificationChannels();
    const fireAt = new Date(Date.now() + Math.max(1, delaySeconds) * 1000);
    await Notifications.scheduleNotificationAsync({
      identifier: `punchout-test-${fireAt.getTime()}`,
      content: {
        title: 'Punchout',
        body: 'Test reminder — notifications are working!',
        sound: 'default',
        data: {
          kind: 'test',
          habitId: null,
          channelId: REMINDERS_CHANNEL_ID,
        },
        ...(Platform.OS === 'android' ? { channelId: REMINDERS_CHANNEL_ID } : {}),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: fireAt,
      },
    });
    return { ok: true };
  } catch (err) {
    console.warn('[notifications] Failed to schedule test notification:', err);
    return { ok: false, reason: 'failed' };
  }
}

/**
 * Schedule a one-off snoozed reminder or alarm `minutes` from now.
 */
export async function scheduleSnoozeNotification(params: {
  title: string;
  body: string;
  kind: 'habit' | 'alarm';
  habitId: string | null;
  channelId?: string | null;
  minutes: number;
}): Promise<boolean> {
  try {
    const status = await getPermissionStatus();
    if (status !== 'granted') return false;
    await ensureNotificationChannels();
    const isAlarm = params.kind === 'alarm';
    const channelId = isAlarm
      ? (params.channelId ?? ALARM_SOFT_CHANNEL_ID)
      : REMINDERS_CHANNEL_ID;
    const fireAt = new Date(Date.now() + Math.max(1, params.minutes) * 60_000);
    await Notifications.scheduleNotificationAsync({
      identifier: `snooze-${params.habitId ?? 'habit'}-${fireAt.getTime()}`,
      content: {
        title: params.title,
        body: params.body,
        sound: isAlarm ? ALARM_SOUND_FILE : 'default',
        categoryIdentifier: isAlarm
          ? NOTIFICATION_CATEGORY_ALARM
          : NOTIFICATION_CATEGORY_HABIT,
        threadIdentifier: isAlarm ? 'punchout-alarms' : 'punchout-habits',
        data: {
          kind: params.kind,
          habitId: params.habitId,
          channelId,
        },
        ...(Platform.OS === 'android' ? { channelId } : {}),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: fireAt,
      },
    });
    return true;
  } catch (err) {
    console.warn('[notifications] Failed to schedule snooze:', err);
    return false;
  }
}

/**
 * Dismiss already-delivered notifications in the OS tray for a completed habit
 * (and optionally all delivered nudges when the whole day is complete).
 */
export async function dismissDeliveredForHabit(
  habitId: string | null,
  dismissNudges = false
): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const presented = await Notifications.getPresentedNotificationsAsync();
    for (const item of presented) {
      const data = item.request.content.data as Record<string, unknown> | undefined;
      const matchesHabit = habitId !== null && data?.habitId === habitId;
      const matchesNudge = dismissNudges && data?.kind === 'nudge';
      if (matchesHabit || matchesNudge) {
        await Notifications.dismissNotificationAsync(item.request.identifier);
      }
    }
  } catch (err) {
    console.warn('[notifications] Failed to dismiss delivered notifications:', err);
  }
}

/**
 * Serialised sync: diffs scheduled notifications against the next planned batch
 * (up to 44 habit reminders + up to 16 nudges, 60 total) if permission is granted.
 */
export function syncNotifications(
  store: Store,
  nudgesConfig: boolean | NudgePlanConfig = true,
  now: Date = new Date()
): Promise<void> {
  syncQueue = syncQueue.then(() => runSync(store, nudgesConfig, now));
  return syncQueue;
}

/** Debounce a burst of store changes into a single notification sync (~500 ms). */
export function scheduleNotificationSync(
  store: Store,
  nudgesConfig: boolean | NudgePlanConfig = true,
  delayMs = 500
): void {
  if (debounceTimer !== null) {
    clearTimeout(debounceTimer);
  }
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void syncNotifications(store, nudgesConfig, new Date());
  }, delayMs);
}
