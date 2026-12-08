import React, { memo, useMemo } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';

import { burstPoints } from '../../logic/comic';
import { useTheme } from '../../theme';

interface BurstProps {
  size?: number;
  points?: number;
  outerRadius?: number;
  innerRadius?: number;
  rotation?: number;
  jitter?: number;
  seed?: string;
  style?: StyleProp<ViewStyle>;
}

/** Decorative comic starburst with fill, ink outline, and hard offset shadow. */
export const Burst = memo(function Burst({
  size = 120,
  points = 10,
  outerRadius,
  innerRadius,
  rotation = -10,
  jitter = 0.08,
  seed = 'burst',
  style,
}: BurstProps) {
  const { theme } = useTheme();
  const rOut = outerRadius ?? size * 0.44;
  const rIn = innerRadius ?? size * 0.28;
  const cx = size / 2;
  const cy = size / 2;

  const ptsString = useMemo(() => {
    const pts = burstPoints({
      cx,
      cy,
      points,
      outerRadius: rOut,
      innerRadius: rIn,
      rotation,
      jitter,
      seed,
    });
    return pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  }, [cx, cy, points, rOut, rIn, rotation, jitter, seed]);

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width: size, height: size }, style]}
    >
      <Svg width={size} height={size}>
        <Polygon points={ptsString} fill={theme.burstInk} transform="translate(3, 3)" />
        <Polygon
          points={ptsString}
          fill={theme.burstFill}
          stroke={theme.burstInk}
          strokeWidth={2.5}
          strokeLinejoin="miter"
        />
      </Svg>
    </View>
  );
});
