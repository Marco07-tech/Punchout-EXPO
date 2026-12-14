import React, { useEffect } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { shakeOffsets } from '../logic/motion';
import { BORDERS, useTheme } from '../theme';
import {
  EASINGS,
  SHAKE_AMPLITUDE_PX,
  SHAKE_CYCLES,
  SHAKE_DURATION_MS,
} from '../theme/motion';

interface ShakeBoxProps {
  /** Increment or change this key whenever a new error should shake. */
  shakeKey: number;
  motionOn: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * Wraps an error box to shake horizontally and flash a danger border
 * when `shakeKey` increments. With `motionOn` false, shows only the border flash.
 */
export const ShakeBox = React.memo(function ShakeBox({
  shakeKey,
  motionOn,
  style,
  children,
}: ShakeBoxProps) {
  const { theme } = useTheme();
  const translateX = useSharedValue(0);
  const flashOpacity = useSharedValue(0);

  useEffect(() => {
    if (shakeKey <= 0) return;

    cancelAnimation(translateX);
    cancelAnimation(flashOpacity);

    if (!motionOn) {
      translateX.value = 0;
      flashOpacity.value = 1;
      return;
    }

    const offsets = shakeOffsets(SHAKE_AMPLITUDE_PX, SHAKE_CYCLES);
    const stepMs = Math.max(16, Math.round(SHAKE_DURATION_MS / offsets.length));
    translateX.value = withSequence(
      ...offsets.map((offset) =>
        withTiming(offset, { duration: stepMs, easing: EASINGS.easeOut })
      )
    );
    flashOpacity.value = 1;
    flashOpacity.value = withTiming(0, {
      duration: SHAKE_DURATION_MS,
      easing: EASINGS.easeOut,
    });

    return () => {
      cancelAnimation(translateX);
      cancelAnimation(flashOpacity);
    };
  }, [shakeKey, motionOn, translateX, flashOpacity]);

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const flashStyle = useAnimatedStyle(() => ({
    opacity: flashOpacity.value,
  }));

  return (
    <Animated.View style={[style, shakeStyle]}>
      <View>
        {children}
        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.flashBorder,
            { borderColor: theme.danger },
            flashStyle,
          ]}
        />
      </View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  flashBorder: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    borderWidth: BORDERS.standard,
  },
});
