import * as Haptics from 'expo-haptics';

import type { Settings } from '../types';
import * as billFeedback from './billFeedback';
import { playSound, setSoundEnabled, stopAllSounds } from './sound';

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

/** Navigation buttons, bottom nav, chips/tiles, opening edit/picker, Settings toggles. */
export function click(): void {
  void playSound('click');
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

/** Start bill receipt print sound and haptics. */
export const startBill = billFeedback.start;

/** Stop bill receipt print sound and haptics immediately. */
export const stopBill = billFeedback.stop;

/** Stop all playing audio (e.g. when app goes to background). */
export const stopAll = stopAllSounds;
