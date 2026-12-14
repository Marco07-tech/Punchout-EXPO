const DEFAULT_STAGGER_STEP_MS = 40;
const DEFAULT_STAGGER_MAX_ITEMS = 6;
const DEFAULT_SHAKE_AMPLITUDE_PX = 6;
const DEFAULT_SHAKE_CYCLES = 3;

export interface DigitRollSlot {
  /** Position index from the right (0 = units, 1 = tens, ...). */
  positionFromRight: number;
  changed: boolean;
  oldDigit: string;
  newDigit: string;
  /** True when this leading digit did not exist in the previous value (e.g. 9 -> 10). */
  enter: boolean;
}

/**
 * Motion is active only when the user's Motion setting is On
 * and the system Reduce Motion accessibility setting is Off.
 */
export function motionEnabled(setting: boolean, reduceMotion: boolean): boolean {
  return Boolean(setting) && !reduceMotion;
}

/**
 * Stagger delay in ms for item `index`, capped so items beyond `maxItems`
 * share the last staggered item's delay and long lists never wait.
 */
export function staggerDelay(
  index: number,
  step: number = DEFAULT_STAGGER_STEP_MS,
  maxItems: number = DEFAULT_STAGGER_MAX_ITEMS
): number {
  const safeIndex = Math.max(0, Math.floor(index));
  const safeMax = Math.max(0, Math.floor(maxItems));
  return Math.min(safeIndex, safeMax) * Math.max(0, step);
}

/**
 * Plan per-digit roll transitions from `oldValue` to `newValue` (right-to-left).
 * Only animates non-negative integer INCREASES. Decreases, equal values, or
 * invalid numbers return [] (instant display, no animation).
 */
export function digitRollPlan(oldValue: number, newValue: number): DigitRollSlot[] {
  if (
    !Number.isInteger(oldValue) ||
    !Number.isInteger(newValue) ||
    oldValue < 0 ||
    newValue <= oldValue
  ) {
    return [];
  }

  const oldStr = String(oldValue);
  const newStr = String(newValue);
  const len = newStr.length;
  const slots: DigitRollSlot[] = [];

  for (let pos = 0; pos < len; pos++) {
    const newDigit = newStr[len - 1 - pos];
    const oldIdx = oldStr.length - 1 - pos;
    const oldDigit = oldIdx >= 0 ? oldStr[oldIdx] : '';
    const enter = oldIdx < 0;
    slots.push({
      positionFromRight: pos,
      changed: enter || oldDigit !== newDigit,
      oldDigit,
      newDigit,
      enter,
    });
  }

  return slots;
}

/**
 * Generate a decaying horizontal shake sequence that alternates sign
 * and always ends at exactly 0.
 */
export function shakeOffsets(
  amplitude: number = DEFAULT_SHAKE_AMPLITUDE_PX,
  cycles: number = DEFAULT_SHAKE_CYCLES
): number[] {
  const safeCycles = Math.max(1, Math.floor(cycles));
  const safeAmp = Math.abs(amplitude);
  if (safeAmp === 0) {
    return [0];
  }

  const steps = safeCycles * 2;
  const offsets: number[] = [];
  for (let i = 0; i < steps; i++) {
    const sign = i % 2 === 0 ? 1 : -1;
    const decay = 1 - i / steps;
    offsets.push(Math.round(sign * safeAmp * decay * 100) / 100);
  }
  offsets.push(0);
  return offsets;
}

const playedEntrances = new Set<string>();

/**
 * Module-level tracker so each screen plays its entrance animation
 * at most once per app launch.
 */
export const entrancePlayed = {
  has(key: string): boolean {
    return playedEntrances.has(key);
  },
  mark(key: string): void {
    playedEntrances.add(key);
  },
  clear(): void {
    playedEntrances.clear();
  },
};
