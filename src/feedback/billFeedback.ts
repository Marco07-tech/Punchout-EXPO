import * as Haptics from 'expo-haptics';

import { playSound, stopAllSounds } from './sound';

export interface BillFeedbackListener {
  onStep?: (step: number) => void;
  onDone?: () => void;
  onReducedMotion?: () => void;
}

export interface BillFeedbackOptions {
  vibration: boolean;
  reducedMotion: boolean;
  listener?: BillFeedbackListener;
}

let timerId: ReturnType<typeof setTimeout> | null = null;
let running = false;

function getNowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/** Stop any in-progress print feedback sequence immediately. */
export function stop(): void {
  running = false;
  if (timerId !== null) {
    clearTimeout(timerId);
    timerId = null;
  }
  stopAllSounds();
}

/**
 * Start the drift-corrected print feedback sequence matching the original timing.
 * Emits step/done/reduced-motion callbacks so sound can subscribe in a later step.
 */
export function start(
  printMs: number,
  steps: number,
  options: BillFeedbackOptions
): void {
  stop();
  running = true;

  const { vibration, reducedMotion, listener } = options;

  if (reducedMotion) {
    void playSound('bill-ding');
    listener?.onReducedMotion?.();
    if (vibration) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    running = false;
    return;
  }

  void playSound('bill-print');

  const stepMs = printMs / steps;
  const startAt = getNowMs();
  let step = 0;

  const next = () => {
    if (!running) return;

    const elapsed = getNowMs() - startAt;
    if (step >= steps || elapsed >= printMs) {
      running = false;
      timerId = null;
      listener?.onDone?.();
      if (vibration) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      return;
    }

    listener?.onStep?.(step);
    if (step % 2 === 0 && vibration) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }

    step++;
    const target = startAt + step * stepMs;
    const delay = Math.max(0, target - getNowMs());
    timerId = setTimeout(next, delay);
  };

  next();
}
