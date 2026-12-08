import React, { memo } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { FONTS, useTheme } from '../../theme';
import { Burst } from './Burst';

interface StampBurstProps {
  word: string;
  size?: number;
  seed?: string;
  style?: StyleProp<ViewStyle>;
}

/** Comic starburst stamp with a tilted Bangers word centered on top. */
export const StampBurst = memo(function StampBurst({
  word,
  size = 180,
  seed = 'stamp',
  style,
}: StampBurstProps) {
  const { theme } = useTheme();

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.wrap, { width: size, height: size }, style]}
    >
      <Burst size={size} points={12} jitter={0.1} seed={seed} />
      <View style={styles.wordWrap}>
        <Text
          maxFontSizeMultiplier={1.1}
          style={[styles.word, { color: theme.burstInk }]}
        >
          {word}
        </Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordWrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  word: {
    fontFamily: FONTS.comic,
    fontSize: 34,
    letterSpacing: 1.5,
    transform: [{ rotate: '-8deg' }],
    textAlign: 'center',
  },
});
