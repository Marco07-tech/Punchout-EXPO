import React, { memo, useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { halftoneDots, type Corner } from '../../logic/comic';
import { COMIC_OPACITY, useTheme } from '../../theme';

interface HalftoneCornerProps {
  width?: number;
  height?: number;
  corner?: Corner;
  step?: number;
  maxRadius?: number;
  reach?: number;
  style?: StyleProp<ViewStyle>;
}

/** Decorative SVG halftone dot corner; never intercepts touches or screen readers. */
export const HalftoneCorner = memo(function HalftoneCorner({
  width: fixedWidth,
  height: fixedHeight,
  corner = 'tr',
  step = 10,
  maxRadius = 3.2,
  reach = 130,
  style,
}: HalftoneCornerProps) {
  const { theme, mode } = useTheme();
  const [measured, setMeasured] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  const width = fixedWidth ?? measured.w;
  const height = fixedHeight ?? measured.h;

  const handleLayout = (e: LayoutChangeEvent) => {
    if (fixedWidth !== undefined && fixedHeight !== undefined) return;
    const { width: w, height: h } = e.nativeEvent.layout;
    if (w !== measured.w || h !== measured.h) {
      setMeasured({ w, h });
    }
  };

  const dots = useMemo(
    () =>
      halftoneDots({
        width,
        height,
        corner,
        step,
        maxRadius,
        reach,
      }),
    [width, height, corner, step, maxRadius, reach]
  );

  const opacity = COMIC_OPACITY[mode].texture;

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={handleLayout}
      style={[StyleSheet.absoluteFill, styles.clip, style]}
    >
      {width > 0 && height > 0 && dots.length > 0 && (
        <Svg width={width} height={height} style={{ opacity }}>
          {dots.map((d, i) => (
            <Circle key={i} cx={d.cx} cy={d.cy} r={d.r} fill={theme.texture} />
          ))}
        </Svg>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
});
