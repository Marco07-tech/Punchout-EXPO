export const FLOATING_BAR_HEIGHT = 60;
export const FLOATING_BAR_MARGIN_X = 20;
export const FLOATING_BAR_MAX_WIDTH = 420;
export const FLOATING_BAR_CONTENT_GAP = 16;

export interface SafeAreaBottomInsets {
  bottom: number;
}

export interface FloatingBarLayout {
  barHeight: number;
  barWidth: number;
  horizontalMargin: number;
  bottomOffset: number;
  contentPaddingBottom: number;
}

/**
 * Compute floating tab bar dimensions, centered horizontal margin, bottom offset,
 * and ScrollView bottom padding so the last item is never covered.
 */
export function floatingBarLayout(
  insets: SafeAreaBottomInsets,
  screenWidth: number
): FloatingBarLayout {
  const safeBottom = Math.max(0, insets.bottom);
  const bottomOffset = Math.max(safeBottom, 12) + 8;
  const safeWidth = Math.max(0, screenWidth);
  const availableWidth = Math.max(0, safeWidth - FLOATING_BAR_MARGIN_X * 2);
  const barWidth = Math.min(FLOATING_BAR_MAX_WIDTH, availableWidth);
  const horizontalMargin = Math.max(0, (safeWidth - barWidth) / 2);
  const contentPaddingBottom = FLOATING_BAR_HEIGHT + bottomOffset + FLOATING_BAR_CONTENT_GAP;

  return {
    barHeight: FLOATING_BAR_HEIGHT,
    barWidth,
    horizontalMargin,
    bottomOffset,
    contentPaddingBottom,
  };
}

/**
 * Decide whether the floating tab bar should hide on scroll.
 * Returns `true` to hide, `false` to show, or `null` when scroll delta is within threshold.
 * Always returns `false` (visible) at the top or bottom of the list.
 */
export function shouldHideBar(
  previousY: number,
  currentY: number,
  thresholdPx: number,
  isAtTop: boolean,
  isAtBottom: boolean
): boolean | null {
  if (isAtTop || isAtBottom) {
    return false;
  }
  const delta = currentY - previousY;
  if (delta >= thresholdPx) {
    return true;
  }
  if (delta <= -thresholdPx) {
    return false;
  }
  return null;
}
