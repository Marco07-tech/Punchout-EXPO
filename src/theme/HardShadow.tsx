import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { HatchFill } from '../components/comic/HatchFill';
import { useTheme } from './ThemeContext';
import { SHADOWS } from './tokens';

interface HardShadowProps {
  children: React.ReactNode;
  offset?: number;
  hatched?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Renders a hard, zero-blur offset shadow behind its child.
 * When `hatched` is true, renders a diagonal manga hatch pattern instead of solid fill.
 */
export function HardShadow({
  children,
  offset = SHADOWS.md,
  hatched = false,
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
            backgroundColor: hatched ? theme.surfaceAlt : theme.shadow,
            borderWidth: hatched ? 1.5 : 0,
            borderColor: theme.border,
          },
        ]}
      >
        {hatched && <HatchFill />}
      </View>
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
