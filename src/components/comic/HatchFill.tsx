import React, { memo, useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Line } from 'react-native-svg';

import { hatchLines } from '../../logic/comic';
import { COMIC_OPACITY, useTheme } from '../../theme';

interface HatchFillProps {
  width?: number;
  height?: number;
  gap?: number;
  angle?: number;
  style?: StyleProp<ViewStyle>;
}

/** Decorative SVG diagonal hatch pattern used for Full-mode card shadows. */
export const HatchFill = memo(function HatchFill({
  width: fixedWidth,
  height: fixedHeight,
  gap = 6,
  angle = -45,
  style,
}: HatchFillProps) {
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

  const lines = useMemo(
    () => hatchLines({ width, height, gap, angle }),
    [width, height, gap, angle]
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
      {width > 0 && height > 0 && lines.length > 0 && (
        <Svg width={width} height={height} style={{ opacity }}>
          {lines.map((l, i) => (
            <Line
              key={i}
              x1={l.x1}
              y1={l.y1}
              x2={l.x2}
              y2={l.y2}
              stroke={theme.texture}
              strokeWidth={1.5}
            />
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
