import type { DateKey, Store } from '../types';
import { allDoneToday } from './store';

export const PRINT_MS = 1920;
export const PRINT_STEPS = 40;
export const BILL_AUTO_OPEN_DELAY_MS = 600;

/**
 * Return true only when the day was NOT fully done before this tick
 * and IS fully done after it.
 */
export function shouldAutoOpenBill(doneBefore: boolean, doneAfter: boolean): boolean {
  return !doneBefore && doneAfter;
}

/**
 * Quantise a 0..1 progress value into discrete steps so the receipt
 * moves in jerky printer increments rather than a smooth slide.
 */
export function steppedProgress(progress: number, steps: number = PRINT_STEPS): number {
  const clamped = Math.max(0, Math.min(1, progress));
  if (steps <= 0) return clamped;
  return Math.floor(clamped * steps) / steps;
}

/** Return true only when every scheduled habit for `today` is done. */
export function canOpenBill(store: Store, today: DateKey): boolean {
  return allDoneToday(store, today);
}
