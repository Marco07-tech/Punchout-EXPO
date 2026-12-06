import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { planNotifications } from '../logic/reminderPlan';
import type { Store } from '../types';
import {
  ensureRemindersChannel,
  getPermissionStatus,
  REMINDERS_CHANNEL_ID,
} from './permission';

// Suppress system banners while the app is in the foreground; the app shows
// its own in-app banner + confirm sound instead.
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

async function runSync(store: Store, now: Date): Promise<void> {
  try {
    const status = await getPermissionStatus();
    if (status !== 'granted') {
      await Notifications.cancelAllScheduledNotificationsAsync();
      return;
    }

    await ensureRemindersChannel();
    await Notifications.cancelAllScheduledNotificationsAsync();

    const items = planNotifications(store, now);
    for (const item of items) {
      await Notifications.scheduleNotificationAsync({
        identifier: item.id,
        content: {
          title: item.title,
          body: item.body,
          sound: 'default',
          ...(Platform.OS === 'android' ? { channelId: REMINDERS_CHANNEL_ID } : {}),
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
 * 7 days (up to 60 items) if permission is granted. Never throws.
 */
export function syncNotifications(store: Store, now: Date = new Date()): Promise<void> {
  syncQueue = syncQueue.then(() => runSync(store, now));
  return syncQueue;
}

/** Debounce a burst of store changes into a single notification sync (~500 ms). */
export function scheduleNotificationSync(store: Store, delayMs = 500): void {
  if (debounceTimer !== null) {
    clearTimeout(debounceTimer);
  }
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void syncNotifications(store, new Date());
  }, delayMs);
}
