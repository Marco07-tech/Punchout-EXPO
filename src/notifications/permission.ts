import Constants from 'expo-constants';
import * as IntentLauncher from 'expo-intent-launcher';
import {
  AndroidAudioContentType,
  AndroidAudioUsage,
  AndroidImportance,
  PermissionStatus,
  getPermissionsAsync,
  requestPermissionsAsync,
  setNotificationChannelAsync,
} from 'expo-notifications';
import { Linking, Platform } from 'react-native';

export type NotificationPermissionStatus = 'granted' | 'denied' | 'undetermined';
export type ExactAlarmStatus = 'ALLOWED' | 'NOT ALLOWED' | 'UNKNOWN';

export const REMINDERS_CHANNEL_ID = 'reminders';
export const NUDGES_CHANNEL_ID = 'nudges';
export const ALARM_LOUD_CHANNEL_ID = 'alarm-loud-v1';
export const ALARM_SOFT_CHANNEL_ID = 'alarm-soft-v1';
export const ALARM_SOUND_FILE = 'punchout_alarm.wav';
/** ~2.9 s vibration pattern for alarm notifications and in-app alarms. */
export const ALARM_VIBRATION_PATTERN = [0, 700, 250, 700, 250, 1000];

function mapStatus(status: PermissionStatus): NotificationPermissionStatus {
  if (status === PermissionStatus.GRANTED) return 'granted';
  if (status === PermissionStatus.DENIED) return 'denied';
  return 'undetermined';
}

/** Ensure the Android "Reminders" notification channel exists. */
export async function ensureRemindersChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await setNotificationChannelAsync(REMINDERS_CHANNEL_ID, {
      name: 'Reminders',
      importance: AndroidImportance.DEFAULT,
    });
  } catch (err) {
    console.warn('[notifications] Failed to create channel:', err);
  }
}

/** Ensure the Android "Nudges" notification channel exists. */
export async function ensureNudgesChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await setNotificationChannelAsync(NUDGES_CHANNEL_ID, {
      name: 'Nudges',
      importance: AndroidImportance.DEFAULT,
    });
  } catch (err) {
    console.warn('[notifications] Failed to create nudges channel:', err);
  }
}

/** Ensure the Android "Alarms (Gym and Study)" channel exists (rings even in silent/vibrate). */
export async function ensureAlarmLoudChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await setNotificationChannelAsync(ALARM_LOUD_CHANNEL_ID, {
      name: 'Alarms (Gym and Study)',
      importance: AndroidImportance.MAX,
      sound: ALARM_SOUND_FILE,
      enableVibrate: true,
      vibrationPattern: ALARM_VIBRATION_PATTERN,
      audioAttributes: {
        usage: AndroidAudioUsage.ALARM,
        contentType: AndroidAudioContentType.SONIFICATION,
      },
    });
  } catch (err) {
    console.warn('[notifications] Failed to create loud alarm channel:', err);
  }
}

/** Ensure the Android "Alarms (other habits)" channel exists (follows ringer mode). */
export async function ensureAlarmSoftChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await setNotificationChannelAsync(ALARM_SOFT_CHANNEL_ID, {
      name: 'Alarms (other habits)',
      importance: AndroidImportance.HIGH,
      sound: ALARM_SOUND_FILE,
      enableVibrate: true,
      vibrationPattern: ALARM_VIBRATION_PATTERN,
      audioAttributes: {
        usage: AndroidAudioUsage.NOTIFICATION,
        contentType: AndroidAudioContentType.SONIFICATION,
      },
    });
  } catch (err) {
    console.warn('[notifications] Failed to create soft alarm channel:', err);
  }
}

/** Ensure all Android notification and alarm channels exist. */
export async function ensureNotificationChannels(): Promise<void> {
  await Promise.all([
    ensureRemindersChannel(),
    ensureNudgesChannel(),
    ensureAlarmLoudChannel(),
    ensureAlarmSoftChannel(),
  ]);
}

/** Return the current notification permission status: "granted", "denied", or "undetermined". */
export async function getPermissionStatus(): Promise<NotificationPermissionStatus> {
  try {
    const res = await getPermissionsAsync();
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
    const res = await requestPermissionsAsync();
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

/**
 * Check exact-alarm capability on this device.
 * Non-Android and Android < 12 (API < 31) do not require SCHEDULE_EXACT_ALARM,
 * so they return 'ALLOWED'. On Android 12+, neither Expo Notifications nor
 * React Native exposes AlarmManager.canScheduleExactAlarms(), so we return 'UNKNOWN'.
 */
export async function getExactAlarmStatus(): Promise<ExactAlarmStatus> {
  if (Platform.OS !== 'android') {
    return 'ALLOWED';
  }
  if (typeof Platform.Version === 'number' && Platform.Version < 31) {
    return 'ALLOWED';
  }
  return 'UNKNOWN';
}

/**
 * Open the Android "Alarms and reminders" settings screen for this app,
 * falling back to general app settings if the intent fails.
 */
export async function openExactAlarmSettings(): Promise<void> {
  if (Platform.OS !== 'android') {
    await Linking.openSettings();
    return;
  }
  const pkg = Constants.expoConfig?.android?.package ?? 'com.marco07tech.punchout';
  try {
    await IntentLauncher.startActivityAsync(
      IntentLauncher.ActivityAction.REQUEST_SCHEDULE_EXACT_ALARM,
      { data: `package:${pkg}` }
    );
  } catch {
    await Linking.openSettings();
  }
}

/**
 * Open the Android battery optimization list so the user can set Punchout
 * to Unrestricted / No restrictions without requesting special permissions.
 */
export async function openBatteryOptimizationSettings(): Promise<void> {
  if (Platform.OS !== 'android') {
    await Linking.openSettings();
    return;
  }
  try {
    await IntentLauncher.startActivityAsync(
      IntentLauncher.ActivityAction.IGNORE_BATTERY_OPTIMIZATION_SETTINGS
    );
  } catch {
    await Linking.openSettings();
  }
}
