import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { pad2 } from '../logic/dates';
import {
  extractTriggerDate,
  type ScheduledDiagnosticItem,
  type SyncProblemEntry,
} from '../logic/diagnostics';
import { planAll } from '../logic/nudges';
import type { Store } from '../types';
import { NUDGE_MESSAGES, messagesForCategory } from './messages';
import {
  ALARM_LOUD_CHANNEL_ID,
  ALARM_SOFT_CHANNEL_ID,
  ALARM_SOUND_FILE,
  NUDGES_CHANNEL_ID,
  REMINDERS_CHANNEL_ID,
  ensureNotificationChannels,
  getPermissionStatus,
  requestNotificationPermission,
} from './permission';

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

/** Read currently scheduled notifications from the OS in a display-friendly shape. */
export async function getScheduledDiagnostics(): Promise<ScheduledDiagnosticItem[]> {
  try {
    const all = await Notifications.getAllScheduledNotificationsAsync();
    return all.map((req) => {
      const data = req.content.data as Record<string, unknown> | undefined;
      const triggerObj =
        req.trigger && typeof req.trigger === 'object'
          ? (req.trigger as Record<string, unknown>)
          : undefined;
      const channelId =
        typeof data?.channelId === 'string'
          ? data.channelId
          : typeof triggerObj?.channelId === 'string'
            ? triggerObj.channelId
            : null;
      return {
        id: req.identifier,
        title: req.content.title ?? 'Punchout',
        kind: typeof data?.kind === 'string' ? data.kind : 'unknown',
        channelId,
        fireAt: extractTriggerDate(req.trigger),
      };
    });
  } catch (err) {
    console.warn('[notifications] Failed to read scheduled notifications:', err);
    return [];
  }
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

async function ensurePermissionForTest(): Promise<boolean> {
  let status = await getPermissionStatus();
  if (status !== 'granted') {
    status = await requestNotificationPermission();
  }
  return status === 'granted';
}

/**
 * Schedule a single test habit reminder ~5 seconds from now without altering
 * the planned schedule. Asks for permission first if needed.
 */
export async function sendTestReminder(store: Store): Promise<boolean> {
  try {
    const granted = await ensurePermissionForTest();
    if (!granted) return false;
    await ensureNotificationChannels();

    const firstHabit = store.habits[0];
    const category = firstHabit?.category ?? 'Water';
    const title = firstHabit?.name ?? 'Water';
    const pool = messagesForCategory(category);
    const template = pool[Math.floor(Math.random() * pool.length)];
    const body = template.replace(/\{name\}/g, title);

    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: 'default',
        data: {
          kind: 'habit',
          habitId: firstHabit?.id ?? null,
        },
        ...(Platform.OS === 'android' ? { channelId: REMINDERS_CHANNEL_ID } : {}),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(Date.now() + 5000),
      },
    });
    return true;
  } catch (err) {
    console.warn('[notifications] Failed to send test reminder:', err);
    return false;
  }
}

/**
 * Schedule a single test nudge ~5 seconds from now without altering
 * the planned schedule. Works even when nudges are turned off.
 */
export async function sendTestNudge(): Promise<boolean> {
  try {
    const granted = await ensurePermissionForTest();
    if (!granted) return false;
    await ensureNotificationChannels();

    const body = NUDGE_MESSAGES[Math.floor(Math.random() * NUDGE_MESSAGES.length)];

    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Punchout',
        body,
        sound: 'default',
        data: {
          kind: 'nudge',
          habitId: null,
        },
        ...(Platform.OS === 'android' ? { channelId: NUDGES_CHANNEL_ID } : {}),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(Date.now() + 5000),
      },
    });
    return true;
  } catch (err) {
    console.warn('[notifications] Failed to send test nudge:', err);
    return false;
  }
}

/**
 * Schedule a single test alarm ~5 seconds from now through the loud (Gym/Study)
 * or soft (other habits) alarm channel without altering the planned schedule.
 */
export async function sendTestAlarm(store: Store, loud: boolean): Promise<boolean> {
  try {
    const granted = await ensurePermissionForTest();
    if (!granted) return false;
    await ensureNotificationChannels();

    const matchingHabit = store.habits.find((h) =>
      loud ? h.type === 'gym' || h.type === 'items' : h.type === 'normal' && h.category !== 'Water' && h.category !== 'Break from screen'
    );
    const category = matchingHabit?.category ?? (loud ? 'Gym' : 'Code');
    const title = matchingHabit?.name ?? (loud ? 'Gym' : 'Code');
    const pool = messagesForCategory(category);
    const template = pool[Math.floor(Math.random() * pool.length)];
    const body = template.replace(/\{name\}/g, title);
    const channelId = loud ? ALARM_LOUD_CHANNEL_ID : ALARM_SOFT_CHANNEL_ID;

    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: ALARM_SOUND_FILE,
        data: {
          kind: 'alarm',
          habitId: matchingHabit?.id ?? null,
          channelId,
        },
        ...(Platform.OS === 'android' ? { channelId } : {}),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(Date.now() + 5000),
      },
    });
    return true;
  } catch (err) {
    console.warn('[notifications] Failed to send test alarm:', err);
    return false;
  }
}
