import { Easing } from 'react-native-reanimated';

/**
 * Shared motion tokens for Punchout.
 * Later steps will reuse these durations, easings, and spring presets
 * across screens and micro-interactions.
 */

export const DURATIONS = {
  fast: 120,
  base: 200,
  slow: 320,
} as const;

export const EASINGS = {
  /** Decelerating curve for elements entering the screen. */
  easeOut: Easing.bezier(0.16, 1, 0.3, 1),
  /** Accelerating curve for elements leaving the screen. */
  easeIn: Easing.bezier(0.7, 0, 0.84, 0),
  /** Symmetric curve for elements moving between positions. */
  easeInOut: Easing.bezier(0.45, 0, 0.55, 1),
} as const;

export const SPRINGS = {
  snappy: {
    damping: 18,
    stiffness: 260,
    mass: 0.9,
  },
  soft: {
    damping: 20,
    stiffness: 140,
    mass: 1,
  },
} as const;

export const STAGGER_STEP_MS = 40;
export const STAGGER_MAX_ITEMS = 6;
export const ENTRANCE_OFFSET_PX = 12;
export const SHAKE_AMPLITUDE_PX = 6;
export const SHAKE_CYCLES = 3;
export const SHAKE_DURATION_MS = 240;
export const TICK_SCALE_DOWN = 0.88;
export const TICK_SCALE_UP = 1.12;
export const CHECK_DRAW_MS = 180;
export const DIGIT_ROLL_MS = 220;
export const DIGIT_STAGGER_MS = 40;
export const BAR_GROW_MS = 320;
