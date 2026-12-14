import * as Haptics from 'expo-haptics';
import { Vibration } from 'react-native';

import { ALARM_VIBRATION_PATTERN } from '../notifications/permission';
import type { SoundName } from '../tools/synth';
import type { Settings } from '../types';
import * as billFeedback from './billFeedback';
import {
  playSound,
  recoverSoundsOnForeground,
  setSoundEnabled,
  setSoundVolume,
  stopAllSounds,
} from './sound';

export type SoundLevel = 'soft' | 'normal' | 'loud';

export const SOUND_LEVEL_VOLUMES: Record<SoundLevel, number> = {
  soft: 0.4,
  normal: 0.7,
  loud: 1.0,
};

let vibrationEnabled = true;

function triggerHaptic(run: () => Promise<void>): void {
  if (!vibrationEnabled) return;
  void run().catch((err) => {
    console.warn('[feedback] Haptic failed:', err);
  });
}

/** Configure sound and vibration settings for all app feedback. */
export function configure(settings: Settings): void {
  vibrationEnabled = settings.vibration;
  setSoundEnabled(settings.sound);
}

/** Set the playback volume preset (Soft / Normal / Loud). */
export function setSoundLevel(level: SoundLevel): void {
  setSoundVolume(SOUND_LEVEL_VOLUMES[level]);
}

/** Generic UI tap (navigation, chips, tiles, toggles): light haptic only, no sound. */
export function tap(): void {
  triggerHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
}

/** Preview click when switching the Sound toggle ON. */
export function click(): void {
  void playSound('click');
  triggerHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
}

/** Play a named sound for the Settings Sound check section. */
export function preview(name: SoundName): void {
  void playSound(name);
  triggerHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
}

/** Checking or unchecking a habit or exercise/topic. */
export function tick(checked: boolean): void {
  void playSound(checked ? 'tick-on' : 'tick-off');
  triggerHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
}

/** Saving a habit or confirming the picker. */
export function confirm(): void {
  void playSound('confirm');
  triggerHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
}

/** Deleting a habit. */
export function remove(): void {
  void playSound('delete');
  triggerHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy));
}

/** Form validation errors and storage-full errors. */
export function error(): void {
  void playSound('error');
  triggerHaptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
}

/** The moment the last tick finishes the day. */
export function dayComplete(): void {
  triggerHaptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
}

/** A reminder arriving while the app is open. */
export function reminderFired(): void {
  void playSound('confirm');
  triggerHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
}

/** An alarm arriving while the app is open (respects in-app Sound, Sound level, and Vibration). */
export function alarmFired(): void {
  void playSound('punchout_alarm');
  if (vibrationEnabled) {
    try {
      Vibration.vibrate(ALARM_VIBRATION_PATTERN);
    } catch (err) {
      console.warn('[feedback] Vibration failed:', err);
    }
  }
}

/** Start bill receipt print sound and haptics. */
export const startBill = billFeedback.start;

/** Stop bill receipt print sound and haptics immediately. */
export const stopBill = billFeedback.stop;

/** Stop all playing audio (e.g. when app goes to background). */
export const stopAll = stopAllSounds;

/** Re-apply audio mode and recover any released players when returning to foreground. */
export const onForeground = recoverSoundsOnForeground;
