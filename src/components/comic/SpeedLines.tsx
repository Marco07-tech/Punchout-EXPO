import React, { memo, useMemo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';

import { speedLineWedges } from '../../logic/comic';
import { COMIC_OPACITY, useTheme } from '../../theme';

interface SpeedLinesProps {
  width: number;
  height: number;
  cx?: number;
  cy?: number;
  count?: number;
  innerRadius?: number;
  outerRadius?: number;
  lineWidth?: number;
  seed?: string;
  color?: string;
  opacity?: number;
  style?: StyleProp<ViewStyle>;
}

/** Decorative radiating manga speed lines; never intercepts touches. */
export const SpeedLines = memo(function SpeedLines({
  width,
  height,
  cx,
  cy,
  count = 26,
  innerRadius = 70,
  outerRadius = 260,
  lineWidth = 6,
  seed = 'speed',
  color,
  opacity,
  style,
}: SpeedLinesProps) {
  const { theme, mode } = useTheme();
  const centerX = cx ?? width / 2;
  const centerY = cy ?? height / 2;

  const wedges = useMemo(
    () =>
      speedLineWedges({
        cx: centerX,
        cy: centerY,
        count,
        innerRadius,
        outerRadius,
        width: lineWidth,
        seed,
      }),
    [centerX, centerY, count, innerRadius, outerRadius, lineWidth, seed]
  );

  const fill = color ?? theme.speedLine;
  const resolvedOpacity = opacity ?? COMIC_OPACITY[mode].speedLine;

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.wrap, { width, height }, style]}
    >
      <Svg width={width} height={height} style={{ opacity: resolvedOpacity }}>
        {wedges.map((w, i) => (
          <Polygon
            key={i}
            points={`${w.x1},${w.y1} ${w.x2},${w.y2} ${w.x3},${w.y3}`}
            fill={fill}
          />
        ))}
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    overflow: 'hidden',
  },
});
