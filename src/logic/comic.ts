import { hashString } from '../notifications/messages';
import type { DateKey } from '../types';
import { BILL_AUTO_OPEN_DELAY_MS } from './bill';

export type ComicLevel = 'off' | 'light' | 'full';
export type Corner = 'tl' | 'tr' | 'bl' | 'br';

export const MAX_HALFTONE_DOTS = 250;
export const MAX_HATCH_LINES = 120;
export const STAMP_BILL_OPEN_DELAY_MS = 900;

export const STAMP_WORDS = ['POW!', 'BAM!', 'SAHI!', 'SHABASH!', 'KHATAM!'] as const;

export interface ComicEffects {
  headerHalftone: boolean;
  captionLabels: boolean;
  tickPop: boolean;
  completionStamp: boolean;
  billSpeedLines: boolean;
  cardHalftone: boolean;
  hatchShadows: boolean;
  animations: boolean;
}

export interface HalftoneDot {
  cx: number;
  cy: number;
  r: number;
}

export interface HalftoneOptions {
  width: number;
  height: number;
  corner: Corner;
  step: number;
  maxRadius: number;
  reach: number;
  minRadius?: number;
}

export interface HatchLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface HatchOptions {
  width: number;
  height: number;
  gap: number;
  angle?: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface BurstOptions {
  cx: number;
  cy: number;
  points: number;
  outerRadius: number;
  innerRadius: number;
  rotation?: number;
  jitter?: number;
  seed?: string;
}

export interface SpeedLineWedge {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  x3: number;
  y3: number;
}

export interface SpeedLinesOptions {
  cx: number;
  cy: number;
  count: number;
  innerRadius: number;
  outerRadius: number;
  width: number;
  seed?: string;
}

/** Deterministic 32-bit PRNG (mulberry32). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Compute which comic/manga effects are active for a level and reduce-motion setting. */
export function effectsFor(level: ComicLevel, reduceMotion: boolean): ComicEffects {
  if (level === 'off') {
    return {
      headerHalftone: false,
      captionLabels: false,
      tickPop: false,
      completionStamp: false,
      billSpeedLines: false,
      cardHalftone: false,
      hatchShadows: false,
      animations: false,
    };
  }

  const isFull = level === 'full';
  return {
    headerHalftone: true,
    captionLabels: true,
    tickPop: !reduceMotion,
    completionStamp: true,
    billSpeedLines: true,
    cardHalftone: isFull,
    hatchShadows: isFull,
    animations: !reduceMotion,
  };
}

/** Delay before auto-opening the bill after completing the day. */
export function billOpenDelay(effects: ComicEffects): number {
  return effects.completionStamp ? STAMP_BILL_OPEN_DELAY_MS : BILL_AUTO_OPEN_DELAY_MS;
}

/** Pick a deterministic stamp word for a given date key. */
export function stampWordFor(dateKey: DateKey): string {
  const idx = hashString(`stamp:${dateKey}`) % STAMP_WORDS.length;
  return STAMP_WORDS[idx];
}

/**
 * Generate a staggered halftone dot grid fading from `corner`.
 * Drops dots smaller than `minRadius` and caps output at 250 dots.
 */
export function halftoneDots({
  width,
  height,
  corner,
  step,
  maxRadius,
  reach,
  minRadius = 0.5,
}: HalftoneOptions): HalftoneDot[] {
  if (width <= 0 || height <= 0 || step <= 0 || maxRadius <= 0 || reach <= 0) {
    return [];
  }

  const cornerX = corner === 'tl' || corner === 'bl' ? 0 : width;
  const cornerY = corner === 'tl' || corner === 'tr' ? 0 : height;

  const dots: HalftoneDot[] = [];
  const rowStep = step * 0.866;

  for (let row = 0, y = step * 0.5; y < height; row++, y += rowStep) {
    const xOffset = row % 2 === 1 ? step * 0.5 : 0;
    for (let x = step * 0.5 + xOffset; x < width; x += step) {
      const dist = Math.hypot(x - cornerX, y - cornerY);
      const t = 1 - dist / reach;
      if (t <= 0) continue;
      const r = maxRadius * t;
      if (r < minRadius) continue;
      dots.push({ cx: x, cy: y, r });
    }
  }

  if (dots.length > MAX_HALFTONE_DOTS) {
    dots.sort((a, b) => b.r - a.r);
    return dots.slice(0, MAX_HALFTONE_DOTS);
  }

  return dots;
}

/**
 * Generate diagonal hatch line segments across `[0..width] x [0..height]`,
 * capped at 120 lines.
 */
export function hatchLines({
  width,
  height,
  gap,
  angle = -45,
}: HatchOptions): HatchLine[] {
  if (width <= 0 || height <= 0 || gap <= 0) {
    return [];
  }

  const rad = (angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  // Unit normal perpendicular to line direction (cos, sin)
  const nx = -sin;
  const ny = cos;

  const corners: [number, number][] = [
    [0, 0],
    [width, 0],
    [0, height],
    [width, height],
  ];
  let minProj = Infinity;
  let maxProj = -Infinity;
  for (const [cx, cy] of corners) {
    const p = cx * nx + cy * ny;
    if (p < minProj) minProj = p;
    if (p > maxProj) maxProj = p;
  }

  const diag = Math.hypot(width, height);
  const span = maxProj - minProj;
  const estimated = Math.floor(span / gap) + 1;
  const effectiveGap = estimated > MAX_HATCH_LINES ? span / (MAX_HATCH_LINES - 1) : gap;

  const lines: HatchLine[] = [];
  for (let p = minProj + effectiveGap * 0.5; p < maxProj; p += effectiveGap) {
    const px = p * nx;
    const py = p * ny;
    // Parameterize line along (cos, sin) and clip against [0, width] x [0, height]
    let tMin = -diag;
    let tMax = diag;

    const clipAxis = (origin: number, dir: number, limit: number): boolean => {
      if (Math.abs(dir) < 1e-9) {
        return origin >= 0 && origin <= limit;
      }
      const t0 = (0 - origin) / dir;
      const t1 = (limit - origin) / dir;
      const lo = Math.min(t0, t1);
      const hi = Math.max(t0, t1);
      tMin = Math.max(tMin, lo);
      tMax = Math.min(tMax, hi);
      return tMin <= tMax;
    };

    if (!clipAxis(px, cos, width) || !clipAxis(py, sin, height)) {
      continue;
    }

    lines.push({
      x1: px + tMin * cos,
      y1: py + tMin * sin,
      x2: px + tMax * cos,
      y2: py + tMax * sin,
    });

    if (lines.length >= MAX_HATCH_LINES) break;
  }

  return lines;
}

/** Generate a deterministic comic starburst polygon (2 * `points` vertices). */
export function burstPoints({
  cx,
  cy,
  points,
  outerRadius,
  innerRadius,
  rotation = 0,
  jitter = 0,
  seed = 'burst',
}: BurstOptions): Point2D[] {
  if (points < 3) return [];
  const rng = mulberry32(hashString(seed));
  const total = points * 2;
  const rotRad = (rotation * Math.PI) / 180;
  const result: Point2D[] = [];

  for (let i = 0; i < total; i++) {
    const isOuter = i % 2 === 0;
    const baseR = isOuter ? outerRadius : innerRadius;
    const rOffset = jitter > 0 ? (rng() * 2 - 1) * jitter * baseR : 0;
    const r = Math.max(1, baseR + rOffset);
    const angle = rotRad + (i * Math.PI) / points;
    result.push({
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
    });
  }

  return result;
}

/** Generate deterministic thin speed-line wedges radiating from `(cx, cy)`. */
export function speedLineWedges({
  cx,
  cy,
  count,
  innerRadius,
  outerRadius,
  width,
  seed = 'speed',
}: SpeedLinesOptions): SpeedLineWedge[] {
  if (count <= 0) return [];
  const rng = mulberry32(hashString(seed));
  const wedges: SpeedLineWedge[] = [];

  for (let i = 0; i < count; i++) {
    const baseAngle = (i * 2 * Math.PI) / count;
    const angleJitter = (rng() - 0.5) * (Math.PI / count) * 0.6;
    const angle = baseAngle + angleJitter;

    const rIn = innerRadius * (0.88 + rng() * 0.24);
    const rOut = outerRadius * (0.82 + rng() * 0.28);
    const halfW = (width * (0.65 + rng() * 0.7)) / 2;

    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const perpX = -sin;
    const perpY = cos;

    // Tip points inward toward the center, wide base sits at outerRadius
    const tipX = cx + cos * rIn;
    const tipY = cy + sin * rIn;
    const baseX = cx + cos * rOut;
    const baseY = cy + sin * rOut;

    wedges.push({
      x1: tipX,
      y1: tipY,
      x2: baseX + perpX * halfW,
      y2: baseY + perpY * halfW,
      x3: baseX - perpX * halfW,
      y3: baseY - perpY * halfW,
    });
  }

  return wedges;
}
