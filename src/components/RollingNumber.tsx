import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { digitRollPlan, type DigitRollSlot } from '../logic/motion';
import { DIGIT_ROLL_MS, DIGIT_STAGGER_MS, EASINGS } from '../theme/motion';

interface RollingDigitProps {
  slot: DigitRollSlot;
  rollId: number;
  lineHeight: number;
  textStyle?: StyleProp<TextStyle>;
}

const RollingDigit = React.memo(function RollingDigit({
  slot,
  rollId,
  lineHeight,
  textStyle,
}: RollingDigitProps) {
  const progress = useSharedValue(slot.changed ? 0 : 1);

  useEffect(() => {
    if (!slot.changed) {
      progress.value = 1;
      return;
    }
    cancelAnimation(progress);
    progress.value = 0;
    progress.value = withDelay(
      slot.positionFromRight * DIGIT_STAGGER_MS,
      withTiming(1, { duration: DIGIT_ROLL_MS, easing: EASINGS.easeOut })
    );
    return () => {
      cancelAnimation(progress);
    };
  }, [rollId, slot.changed, slot.positionFromRight, progress]);

  const oldStyle = useAnimatedStyle(() => ({
    opacity: 1 - progress.value,
    transform: [{ translateY: -progress.value * lineHeight }],
  }));

  const newStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * lineHeight }],
  }));

  if (!slot.changed) {
    return <Text style={[textStyle, { lineHeight }]}>{slot.newDigit}</Text>;
  }

  return (
    <View style={[styles.digitClip, { height: lineHeight }]}>
      {!slot.enter && (
        <Animated.Text style={[textStyle, styles.absDigit, { lineHeight }, oldStyle]}>
          {slot.oldDigit}
        </Animated.Text>
      )}
      <Animated.Text style={[textStyle, { lineHeight }, newStyle]}>
        {slot.newDigit}
      </Animated.Text>
    </View>
  );
});

interface RollingNumberProps {
  value: number;
  motionOn: boolean;
  lineHeight?: number;
  style?: StyleProp<TextStyle>;
}

/**
 * Displays an integer and animates changed digits upward when the value increases
 * and `motionOn` is true. Decreases, unchanged values, and first render are instant.
 */
export const RollingNumber = React.memo(function RollingNumber({
  value,
  motionOn,
  lineHeight = 18,
  style,
}: RollingNumberProps) {
  const prevValueRef = useRef<number | null>(null);
  const [rollState, setRollState] = useState<{
    rollId: number;
    slots: DigitRollSlot[];
  }>({ rollId: 0, slots: [] });

  useEffect(() => {
    const prev = prevValueRef.current;
    prevValueRef.current = value;
    if (prev === null || !motionOn) {
      setRollState((s) => (s.slots.length === 0 ? s : { rollId: s.rollId, slots: [] }));
      return;
    }
    const plan = digitRollPlan(prev, value);
    if (plan.length === 0) {
      setRollState((s) => (s.slots.length === 0 ? s : { rollId: s.rollId, slots: [] }));
      return;
    }
    setRollState((s) => ({ rollId: s.rollId + 1, slots: plan }));
  }, [value, motionOn]);

  if (!motionOn || rollState.slots.length === 0) {
    return <Text style={[style, { lineHeight }]}>{value}</Text>;
  }

  // Slots are ordered right-to-left; reverse for left-to-right visual rendering.
  const ordered = [...rollState.slots].reverse();

  return (
    <View
      style={[styles.row, { height: lineHeight }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {ordered.map((slot) => (
        <RollingDigit
          key={slot.positionFromRight}
          slot={slot}
          rollId={rollState.rollId}
          lineHeight={lineHeight}
          textStyle={style}
        />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  digitClip: {
    overflow: 'hidden',
    justifyContent: 'center',
  },
  absDigit: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
});
