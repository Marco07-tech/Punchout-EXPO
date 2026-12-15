import type { ThemeMode } from '../theme/tokens';

export interface GlyphDot {
  cx: number;
  cy: number;
  r: number;
}

export const PULL_THRESHOLD = 64;
export const PULL_LINEAR = 90;
export const PULL_MAX = 132;
export const PULL_SLACK = -8;
export const DETENT_PX = 5;
export const TAP_MAX_MOVE_PX = 5;
export const TAP_MAX_MS = 400;

export const REVEAL_MS = 700;
export const REVEAL_MIN_RADIUS_FRACTION = 0.04;
export const REVEAL_EXPONENT = 2.6;
export const REVEAL_EDGE_PADDING_PX = 12;

export const CORD_REST_LENGTH = 56;
export const CORD_STROKE_REST = 2.4;
export const CORD_STROKE_TENSION = 1.6;
export const CORD_SWING_LIMIT_RAD = 1;
export const CORD_BOW_FACTOR = 0.3;

export const HANDLE_WIDTH = 30;
export const HANDLE_HEIGHT = 54;
export const HANDLE_HIT_WIDTH = 64;
export const HANDLE_HIT_HEIGHT = 96;
export const HANDLE_BORDER_WIDTH = 2;

export const CHIP_FADE_MS = 120;
export const DETENT_MS = 90;
export const CAPTURE_TIMEOUT_MS = 300;
export const FALLBACK_FADE_MS = 150;

export const SUN_GLYPH = ['#.#.#', '.###.', '#####', '.###.', '#.#.#'] as const;
export const MOON_GLYPH = ['.##..', '##...', '##...', '##...', '.##..'] as const;

export interface ReleaseDecisionInput {
  stretch: number;
  movedPx: number;
  durationMs: number;
}

export type ReleaseOutcome = 'toggle' | 'cancel';

export interface SpringParams {
  stiffness: number;
  damping: number;
  mass: number;
}

export interface CurveControlPoint {
  cx: number;
  cy: number;
}

/**
 * Map raw vertical drag distance (px) to cord stretch with slack above 0
 * and progressive resistance beyond `PULL_LINEAR`, capped at `PULL_MAX`.
 */
export function pullResistance(rawPx: number): number {
  'worklet';
  if (rawPx < 0) {
    return Math.max(rawPx * 0.15, PULL_SLACK);
  }
  if (rawPx <= PULL_LINEAR) {
    return rawPx;
  }
  return Math.min(PULL_LINEAR + (rawPx - PULL_LINEAR) * 0.35, PULL_MAX);
}

/** True when the cord stretch has reached or passed the toggle threshold. */
export function isArmed(stretch: number): boolean {
  'worklet';
  return stretch >= PULL_THRESHOLD;
}

/**
 * Smooth 5 px detent offset applied when crossing the armed threshold.
 * `progress01` is the 0..1 blend between disarmed (0) and armed (1).
 */
export function detentOffset(armed: boolean, progress01: number): number {
  'worklet';
  const p = Math.min(1, Math.max(0, progress01));
  const eased = armed ? 1 - (1 - p) * (1 - p) : p * p;
  return DETENT_PX * eased;
}

/** Decide on finger release whether to toggle the theme or snap back. */
export function releaseDecision({
  stretch,
  movedPx,
  durationMs,
}: ReleaseDecisionInput): ReleaseOutcome {
  'worklet';
  const isTap = movedPx < TAP_MAX_MOVE_PX && durationMs < TAP_MAX_MS;
  if (isTap || isArmed(stretch)) {
    return 'toggle';
  }
  return 'cancel';
}

/** Return the opposite resolved theme mode. */
export function nextTheme(resolved: ThemeMode): ThemeMode {
  return resolved === 'dark' ? 'light' : 'dark';
}

/**
 * Compute the circular reveal hole radius at normalized progress `0..1`.
 * Starts at `REVEAL_MIN_RADIUS_FRACTION * maxRadius` and eases out to `maxRadius`.
 */
export function revealRadius(progress01: number, maxRadius: number): number {
  'worklet';
  const p = Math.min(1, Math.max(0, progress01));
  const eased =
    REVEAL_MIN_RADIUS_FRACTION +
    (1 - REVEAL_MIN_RADIUS_FRACTION) * (1 - Math.pow(1 - p, REVEAL_EXPONENT));
  return maxRadius * eased;
}

/** Distance from the cord anchor to the farthest screen corner plus edge padding. */
export function maxRevealRadius(
  anchorX: number,
  anchorY: number,
  width: number,
  height: number
): number {
  const dTL = Math.hypot(anchorX, anchorY);
  const dTR = Math.hypot(width - anchorX, anchorY);
  const dBL = Math.hypot(anchorX, height - anchorY);
  const dBR = Math.hypot(width - anchorX, height - anchorY);
  return Math.max(dTL, dTR, dBL, dBR) + REVEAL_EDGE_PADDING_PX;
}

/** Convert natural frequency `omega` and damping ratio `zeta` into Reanimated spring config. */
export function springFromOmegaZeta(omega: number, zeta: number, mass = 1): SpringParams {
  return {
    stiffness: Math.round(mass * omega * omega * 1e6) / 1e6,
    damping: Math.round(2 * zeta * mass * omega * 1e6) / 1e6,
    mass,
  };
}

export const STRETCH_SPRING: SpringParams = springFromOmegaZeta(20, 0.28);
export const SWING_SPRING: SpringParams = springFromOmegaZeta(6, 0.15);

/**
 * Quadratic Bezier control point from `(anchorX, 0)` to `(endX, endY)`,
 * bowing opposite the horizontal swing direction.
 */
export function cordCurve(
  anchorX: number,
  endX: number,
  endY: number,
  bow: number
): CurveControlPoint {
  'worklet';
  const midX = (anchorX + endX) * 0.5;
  const dx = endX - anchorX;
  return {
    cx: midX - dx * bow,
    cy: endY * 0.5,
  };
}

/** Convert a 5x5 ASCII dot glyph (`#` = lit) into centered dot coordinates. */
export function glyphDots(
  glyph: readonly string[],
  pitch: number,
  radius: number
): GlyphDot[] {
  const rows = glyph.length;
  if (rows === 0) return [];
  const cols = glyph[0].length;
  const halfCols = (cols - 1) * 0.5;
  const halfRows = (rows - 1) * 0.5;
  const dots: GlyphDot[] = [];

  for (let r = 0; r < rows; r++) {
    const row = glyph[r];
    for (let c = 0; c < row.length; c++) {
      if (row[c] === '#') {
        dots.push({
          cx: (c - halfCols) * pitch,
          cy: (r - halfRows) * pitch,
          r: radius,
        });
      }
    }
  }

  return dots;
}
