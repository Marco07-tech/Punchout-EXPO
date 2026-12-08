import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { planAll } from '../logic/nudges';
import type { Store } from '../types';
import { NUDGE_MESSAGES, messagesForCategory } from './messages';
import {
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

let syncQueue: Promise<void> = Promise.resolve();
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

async function runSync(store: Store, nudgesEnabled: boolean, now: Date): Promise<void> {
  try {
    const status = await getPermissionStatus();
    if (status !== 'granted') {
      await Notifications.cancelAllScheduledNotificationsAsync();
      return;
    }

    await ensureNotificationChannels();
    await Notifications.cancelAllScheduledNotificationsAsync();

    const items = planAll(store, now, nudgesEnabled);
    for (const item of items) {
      const channelId = item.kind === 'nudge' ? NUDGES_CHANNEL_ID : REMINDERS_CHANNEL_ID;
      await Notifications.scheduleNotificationAsync({
        identifier: item.id,
        content: {
          title: item.title,
          body: item.body,
          sound: 'default',
          data: {
            kind: item.kind,
            habitId: item.habitId,
          },
          ...(Platform.OS === 'android' ? { channelId } : {}),
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: item.fireAt,
        },
      });
    }
  } catch (err) {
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
