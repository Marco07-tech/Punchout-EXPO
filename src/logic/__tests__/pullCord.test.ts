import {
  DETENT_PX,
  MOON_GLYPH,
  PULL_LINEAR,
  PULL_MAX,
  PULL_SLACK,
  PULL_THRESHOLD,
  REVEAL_EDGE_PADDING_PX,
  REVEAL_EXPONENT,
  REVEAL_MIN_RADIUS_FRACTION,
  STRETCH_SPRING,
  SUN_GLYPH,
  SWING_SPRING,
  TAP_MAX_MOVE_PX,
  TAP_MAX_MS,
  cordCurve,
  detentOffset,
  glyphDots,
  isArmed,
  maxRevealRadius,
  nextTheme,
  pullResistance,
  releaseDecision,
  revealRadius,
  springFromOmegaZeta,
} from '../pullCord';

describe('pullResistance', () => {
  test('maps negative pulls with 0.15 slack clamped at PULL_SLACK', () => {
    expect(pullResistance(-20)).toBeCloseTo(-3, 5);
    expect(pullResistance(-100)).toBe(PULL_SLACK);
    expect(pullResistance(-1000)).toBe(PULL_SLACK);
  });

  test('is linear from 0 through PULL_LINEAR', () => {
    expect(pullResistance(0)).toBe(0);
    expect(pullResistance(64)).toBe(64);
    expect(pullResistance(90)).toBe(PULL_LINEAR);
  });

  test('grows at 0.35 beyond PULL_LINEAR and caps at PULL_MAX', () => {
    expect(pullResistance(91)).toBeCloseTo(90 + 0.35, 5);
    // 90 + (x - 90) * 0.35 = 132 => x = 90 + 42 / 0.35 = 210
    expect(pullResistance(132)).toBeCloseTo(90 + 42 * 0.35, 5);
    expect(pullResistance(210)).toBe(PULL_MAX);
    expect(pullResistance(500)).toBe(PULL_MAX);
  });
});

describe('isArmed', () => {
  test('returns true at and above PULL_THRESHOLD, false below', () => {
    expect(isArmed(PULL_THRESHOLD - 0.1)).toBe(false);
    expect(isArmed(PULL_THRESHOLD)).toBe(true);
    expect(isArmed(PULL_THRESHOLD + 20)).toBe(true);
  });
});

describe('detentOffset', () => {
  test('eases in to DETENT_PX when armed and eases out to 0 when disarmed', () => {
    expect(detentOffset(true, 0)).toBe(0);
    expect(detentOffset(true, 1)).toBe(DETENT_PX);
    expect(detentOffset(true, 0.5)).toBeGreaterThan(0);
    expect(detentOffset(true, 0.5)).toBeLessThan(DETENT_PX);

    expect(detentOffset(false, 1)).toBe(DETENT_PX);
    expect(detentOffset(false, 0)).toBe(0);
    expect(detentOffset(false, 0.5)).toBeGreaterThan(0);
    expect(detentOffset(false, 0.5)).toBeLessThan(DETENT_PX);

    // Clamping outside 0..1
    expect(detentOffset(true, -0.5)).toBe(0);
    expect(detentOffset(true, 1.5)).toBe(DETENT_PX);
  });
});

describe('releaseDecision', () => {
  test('returns toggle for a quick tap with tiny movement', () => {
    expect(
      releaseDecision({
        stretch: 2,
        movedPx: TAP_MAX_MOVE_PX - 1,
        durationMs: TAP_MAX_MS - 1,
      })
    ).toBe('toggle');
  });

  test('returns cancel for a short pull that is not a tap and not armed', () => {
    expect(
      releaseDecision({
        stretch: PULL_THRESHOLD - 1,
        movedPx: 30,
        durationMs: 250,
      })
    ).toBe('cancel');
  });

  test('returns toggle for an armed pull regardless of duration or movement', () => {
    expect(
      releaseDecision({
        stretch: PULL_THRESHOLD,
        movedPx: 80,
        durationMs: 900,
      })
    ).toBe('toggle');
  });

  test('returns cancel for a slow tiny move (exceeds TAP_MAX_MS and not armed)', () => {
    expect(
      releaseDecision({
        stretch: 2,
        movedPx: 1,
        durationMs: TAP_MAX_MS,
      })
    ).toBe('cancel');
  });
});

describe('nextTheme', () => {
  test('flips light and dark', () => {
    expect(nextTheme('dark')).toBe('light');
    expect(nextTheme('light')).toBe('dark');
  });
});

describe('revealRadius', () => {
  test('computes eased radius at 0, 0.5, and 1 and clamps out-of-range progress', () => {
    const maxR = 1000;
    expect(revealRadius(0, maxR)).toBeCloseTo(maxR * REVEAL_MIN_RADIUS_FRACTION, 5);
    const expectedMid =
      maxR *
      (REVEAL_MIN_RADIUS_FRACTION +
        (1 - REVEAL_MIN_RADIUS_FRACTION) * (1 - Math.pow(0.5, REVEAL_EXPONENT)));
    expect(revealRadius(0.5, maxR)).toBeCloseTo(expectedMid, 5);
    expect(revealRadius(1, maxR)).toBeCloseTo(maxR, 5);

    expect(revealRadius(-1, maxR)).toBeCloseTo(revealRadius(0, maxR), 5);
    expect(revealRadius(2, maxR)).toBeCloseTo(maxR, 5);
  });
});

describe('maxRevealRadius', () => {
  const w = 400;
  const h = 800;

  test('uses farthest corner plus REVEAL_EDGE_PADDING_PX for each corner anchor', () => {
    const diag = Math.hypot(w, h) + REVEAL_EDGE_PADDING_PX;
    expect(maxRevealRadius(0, 0, w, h)).toBeCloseTo(diag, 5);
    expect(maxRevealRadius(w, 0, w, h)).toBeCloseTo(diag, 5);
    expect(maxRevealRadius(0, h, w, h)).toBeCloseTo(diag, 5);
    expect(maxRevealRadius(w, h, w, h)).toBeCloseTo(diag, 5);

    // Top-right cord anchor (360, 0): farthest corner is bottom-left (0, 800)
    expect(maxRevealRadius(360, 0, w, h)).toBeCloseTo(
      Math.hypot(360, 800) + REVEAL_EDGE_PADDING_PX,
      5
    );
  });
});

describe('springFromOmegaZeta', () => {
  test('converts omega and zeta into stiffness and damping', () => {
    expect(STRETCH_SPRING).toEqual({ stiffness: 400, damping: 11.2, mass: 1 });
    expect(SWING_SPRING).toEqual({ stiffness: 36, damping: 1.8, mass: 1 });
    expect(springFromOmegaZeta(10, 0.5, 2)).toEqual({
      stiffness: 200,
      damping: 20,
      mass: 2,
    });
  });
});

describe('cordCurve', () => {
  test('bows opposite the swing direction and stays straight when centered', () => {
    expect(cordCurve(100, 100, 60, 0.3)).toEqual({ cx: 100, cy: 30 });
    const rightSwing = cordCurve(100, 140, 60, 0.3);
    expect(rightSwing.cx).toBeLessThan(120);
    expect(rightSwing.cy).toBe(30);
    const leftSwing = cordCurve(100, 60, 60, 0.3);
    expect(leftSwing.cx).toBeGreaterThan(80);
  });
});

describe('glyphDots', () => {
  test('extracts lit cell centres for SUN and MOON glyphs', () => {
    const sun = glyphDots(SUN_GLYPH, 3, 1.1);
    // SUN: 3 + 3 + 5 + 3 + 3 = 17 lit dots
    expect(sun).toHaveLength(17);
    expect(sun.every((d) => d.r === 1.1)).toBe(true);
    // Center dot (row 2, col 2) should be at (0, 0)
    expect(sun).toContainEqual({ cx: 0, cy: 0, r: 1.1 });
    // Top-left corner (row 0, col 0) should be at (-6, -6)
    expect(sun).toContainEqual({ cx: -6, cy: -6, r: 1.1 });

    const moon = glyphDots(MOON_GLYPH, 3, 1.1);
    // MOON: 2 + 2 + 2 + 2 + 2 = 10 lit dots
    expect(moon).toHaveLength(10);
    expect(moon).not.toContainEqual({ cx: 0, cy: 0, r: 1.1 });
  });
});
