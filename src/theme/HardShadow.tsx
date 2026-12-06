import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { COLORS, SHADOWS } from './tokens';

interface HardShadowProps {
  children: React.ReactNode;
  offset?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Renders a hard, zero-blur offset ink shadow behind its child.
 * Works identically on both Android and iOS.
 */
export function HardShadow({
  children,
  offset = SHADOWS.md,
  style,
}: HardShadowProps) {
  return (
    <View style={[styles.wrapper, { marginRight: offset, marginBottom: offset }, style]}>
      <View
        pointerEvents="none"
        style={[
          styles.shadow,
          {
            top: offset,
            left: offset,
            right: -offset,
            bottom: -offset,
          },
        ]}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
  },
  shadow: {
    position: 'absolute',
    backgroundColor: COLORS.ink,
  },
});
