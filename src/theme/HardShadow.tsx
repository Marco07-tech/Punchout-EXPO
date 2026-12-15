import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from './ThemeContext';
import { SHADOWS } from './tokens';

interface HardShadowProps {
  children: React.ReactNode;
  offset?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Renders a hard, zero-blur offset shadow behind its child.
 */
export function HardShadow({
  children,
  offset = SHADOWS.md,
  style,
}: HardShadowProps) {
  const { theme } = useTheme();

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
            backgroundColor: theme.shadow,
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
  },
});
