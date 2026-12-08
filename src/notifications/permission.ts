import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

export type NotificationPermissionStatus = 'granted' | 'denied' | 'undetermined';

export const REMINDERS_CHANNEL_ID = 'reminders';
export const NUDGES_CHANNEL_ID = 'nudges';

function mapStatus(status: Notifications.PermissionStatus): NotificationPermissionStatus {
  if (status === Notifications.PermissionStatus.GRANTED) return 'granted';
  if (status === Notifications.PermissionStatus.DENIED) return 'denied';
  return 'undetermined';
}

/** Ensure the Android "Reminders" notification channel exists. */
export async function ensureRemindersChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(REMINDERS_CHANNEL_ID, {
      name: 'Reminders',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  } catch (err) {
    console.warn('[notifications] Failed to create channel:', err);
  }
}

/** Ensure the Android "Nudges" notification channel exists. */
export async function ensureNudgesChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(NUDGES_CHANNEL_ID, {
      name: 'Nudges',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  } catch (err) {
    console.warn('[notifications] Failed to create nudges channel:', err);
  }
}

/** Ensure both Android notification channels exist. */
export async function ensureNotificationChannels(): Promise<void> {
  await Promise.all([ensureRemindersChannel(), ensureNudgesChannel()]);
}

/** Return the current notification permission status: "granted", "denied", or "undetermined". */
export async function getPermissionStatus(): Promise<NotificationPermissionStatus> {
  try {
    const res = await Notifications.getPermissionsAsync();
    return mapStatus(res.status);
  } catch (err) {
    console.warn('[notifications] Failed to get permission status:', err);
    return 'denied';
  }
}

/** Ask the OS for notification permission (creating the Android channel first). */
export async function requestNotificationPermission(): Promise<NotificationPermissionStatus> {
  try {
    await ensureNotificationChannels();
    const res = await Notifications.requestPermissionsAsync();
    return mapStatus(res.status);
  } catch (err) {
    console.warn('[notifications] Failed to request permission:', err);
    return 'denied';
  }
}

/**
 * Ask for notification permission on the first habit save while status is still undetermined.
 * Never asks again automatically once granted or denied.
 */
export async function maybeAskPermissionOnFirstHabitSave(): Promise<{
  status: NotificationPermissionStatus;
  deniedNow: boolean;
}> {
  const current = await getPermissionStatus();
  if (current !== 'undetermined') {
    return { status: current, deniedNow: false };
  }
  const next = await requestNotificationPermission();
  return { status: next, deniedNow: next === 'denied' };
}
