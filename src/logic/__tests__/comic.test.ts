import { BILL_AUTO_OPEN_DELAY_MS } from '../bill';
import {
  MAX_HALFTONE_DOTS,
  MAX_HATCH_LINES,
  STAMP_BILL_OPEN_DELAY_MS,
  STAMP_WORDS,
  billOpenDelay,
  burstPoints,
  effectsFor,
  halftoneDots,
  hatchLines,
  speedLineWedges,
  stampWordFor,
} from '../comic';

describe('comic pure geometry', () => {
  test('halftoneDots is deterministic, respects corner fading, minRadius, and 250 cap', () => {
    const opts = {
      width: 400,
      height: 300,
      corner: 'tr' as const,
      step: 8,
      maxRadius: 3.5,
      reach: 500,
      minRadius: 0.5,
    };
    const a = halftoneDots(opts);
    const b = halftoneDots(opts);
    expect(a).toEqual(b);
    expect(a.length).toBeLessThanOrEqual(MAX_HALFTONE_DOTS);
    expect(a.length).toBeGreaterThan(0);

    for (const dot of a) {
      expect(dot.r).toBeGreaterThanOrEqual(0.5);
      expect(dot.cx).toBeGreaterThanOrEqual(0);
      expect(dot.cx).toBeLessThan(400);
      expect(dot.cy).toBeGreaterThanOrEqual(0);
      expect(dot.cy).toBeLessThan(300);
    }

    // Closest dot to top-right should be larger than a dot near bottom-left
    const tlDots = halftoneDots({
      width: 120,
      height: 120,
      corner: 'tl',
      step: 20,
      maxRadius: 4,
      reach: 160,
    });
    const nearTl = tlDots.find((d) => d.cx < 20 && d.cy < 20)!;
    const farTl = tlDots[tlDots.length - 1];
    expect(nearTl.r).toBeGreaterThan(farTl.r);
  });

  test('hatchLines is deterministic and capped at 120 lines', () => {
    const a = hatchLines({ width: 500, height: 500, gap: 2, angle: -45 });
    const b = hatchLines({ width: 500, height: 500, gap: 2, angle: -45 });
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(0);
    expect(a.length).toBeLessThanOrEqual(MAX_HATCH_LINES);
  });

  test('burstPoints is deterministic and alternates outer and inner radii', () => {
    const opts = {
      cx: 100,
      cy: 100,
      points: 10,
      outerRadius: 60,
      innerRadius: 40,
      jitter: 0,
      seed: 'test-burst',
    };
    const pts = burstPoints(opts);
    expect(pts).toEqual(burstPoints(opts));
    expect(pts).toHaveLength(20);

    for (let i = 0; i < pts.length; i++) {
      const dist = Math.hypot(pts[i].x - 100, pts[i].y - 100);
      expect(dist).toBeCloseTo(i % 2 === 0 ? 60 : 40, 5);
    }
  });

  test('speedLineWedges is deterministic and returns requested count', () => {
    const opts = {
      cx: 150,
      cy: 150,
      count: 24,
      innerRadius: 60,
      outerRadius: 180,
      width: 6,
      seed: '2026-11-09',
    };
    const wedges = speedLineWedges(opts);
    expect(wedges).toEqual(speedLineWedges(opts));
    expect(wedges).toHaveLength(24);
  });

  test('stampWordFor is stable for the same date and always in STAMP_WORDS', () => {
    const word = stampWordFor('2026-11-09');
    expect(stampWordFor('2026-11-09')).toBe(word);
    expect(STAMP_WORDS).toContain(word);
  });

  test('effectsFor handles every level and reduceMotion combination', () => {
    expect(effectsFor('off', false)).toEqual({
      headerHalftone: false,
      captionLabels: false,
      tickPop: false,
      completionStamp: false,
      billSpeedLines: false,
      cardHalftone: false,
      hatchShadows: false,
      animations: false,
    });
    expect(effectsFor('off', true)).toEqual(effectsFor('off', false));

    expect(effectsFor('light', false)).toEqual({
      headerHalftone: true,
      captionLabels: true,
      tickPop: true,
      completionStamp: true,
      billSpeedLines: true,
      cardHalftone: false,
      hatchShadows: false,
      animations: true,
    });
    expect(effectsFor('light', true)).toEqual({
      headerHalftone: true,
      captionLabels: true,
      tickPop: false,
      completionStamp: true,
      billSpeedLines: true,
      cardHalftone: false,
      hatchShadows: false,
      animations: false,
    });

    expect(effectsFor('full', false)).toEqual({
      headerHalftone: true,
      captionLabels: true,
      tickPop: true,
      completionStamp: true,
      billSpeedLines: true,
      cardHalftone: true,
      hatchShadows: true,
      animations: true,
    });
    expect(effectsFor('full', true)).toEqual({
      headerHalftone: true,
      captionLabels: true,
      tickPop: false,
      completionStamp: true,
      billSpeedLines: true,
      cardHalftone: true,
      hatchShadows: true,
      animations: false,
    });
  });

  test('billOpenDelay returns 900 ms when completionStamp is on and 600 ms when off', () => {
    expect(billOpenDelay(effectsFor('off', false))).toBe(BILL_AUTO_OPEN_DELAY_MS);
    expect(billOpenDelay(effectsFor('light', false))).toBe(STAMP_BILL_OPEN_DELAY_MS);
    expect(billOpenDelay(effectsFor('light', true))).toBe(STAMP_BILL_OPEN_DELAY_MS);
    expect(billOpenDelay(effectsFor('full', false))).toBe(STAMP_BILL_OPEN_DELAY_MS);
  });
});
