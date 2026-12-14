import {
  FLOATING_BAR_CONTENT_GAP,
  FLOATING_BAR_HEIGHT,
  FLOATING_BAR_MAX_WIDTH,
  floatingBarLayout,
  shouldHideBar,
} from '../tabBar';

describe('floatingBarLayout', () => {
  test('computes standard phone layout with zero bottom inset', () => {
    const layout = floatingBarLayout({ bottom: 0 }, 390);
    expect(layout.barHeight).toBe(FLOATING_BAR_HEIGHT);
    expect(layout.barWidth).toBe(350);
    expect(layout.horizontalMargin).toBe(20);
    expect(layout.bottomOffset).toBe(20); // max(0, 12) + 8
    expect(layout.contentPaddingBottom).toBe(
      FLOATING_BAR_HEIGHT + 20 + FLOATING_BAR_CONTENT_GAP
    );
  });

  test('respects large bottom safe area inset (three-button or tall gesture nav)', () => {
    const layout = floatingBarLayout({ bottom: 48 }, 400);
    expect(layout.bottomOffset).toBe(56); // max(48, 12) + 8
    expect(layout.contentPaddingBottom).toBe(
      FLOATING_BAR_HEIGHT + 56 + FLOATING_BAR_CONTENT_GAP
    );
  });

  test('caps bar width at 420 and centers on wide screens', () => {
    const layout = floatingBarLayout({ bottom: 16 }, 800);
    expect(layout.barWidth).toBe(FLOATING_BAR_MAX_WIDTH);
    expect(layout.horizontalMargin).toBe((800 - FLOATING_BAR_MAX_WIDTH) / 2);
  });

  test('handles tiny screen width without negative dimensions', () => {
    const layout = floatingBarLayout({ bottom: 0 }, 32);
    expect(layout.barWidth).toBe(0);
    expect(layout.horizontalMargin).toBe(16);
    expect(layout.contentPaddingBottom).toBeGreaterThan(FLOATING_BAR_HEIGHT);
  });
});

describe('shouldHideBar', () => {
  test('always shows bar at top or bottom of list regardless of scroll direction', () => {
    expect(shouldHideBar(0, 100, 10, true, false)).toBe(false);
    expect(shouldHideBar(500, 600, 10, false, true)).toBe(false);
    expect(shouldHideBar(0, 0, 10, true, true)).toBe(false);
  });

  test('hides on scroll down past threshold and shows on scroll up past threshold', () => {
    expect(shouldHideBar(100, 115, 10, false, false)).toBe(true);
    expect(shouldHideBar(115, 100, 10, false, false)).toBe(false);
  });

  test('returns null for small jitter within threshold', () => {
    expect(shouldHideBar(100, 105, 10, false, false)).toBeNull();
    expect(shouldHideBar(100, 95, 10, false, false)).toBeNull();
  });
});
