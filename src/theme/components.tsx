import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { HardShadow } from './HardShadow';
import { useTheme } from './ThemeContext';
import { DURATIONS, SPRINGS } from './motion';
import { BORDERS, FONTS, SHADOWS, type ThemeColors } from './tokens';

interface CardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  shadowOffset?: number;
}

/** Surface card with 3px border, zero radius, and hard offset shadow. */
export function Card({ children, style, shadowOffset = SHADOWS.lg }: CardProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <HardShadow offset={shadowOffset}>
      <View style={[styles.card, style]}>{children}</View>
    </HardShadow>
  );
}

interface PrimaryButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  small?: boolean;
  icon?: React.ReactNode;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/** Accent brutalist action button with 3px border and hard shadow. */
export function PrimaryButton({
  label,
  onPress,
  disabled = false,
  small = false,
  icon,
  accessibilityLabel,
  style,
}: PrimaryButtonProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <HardShadow offset={small ? SHADOWS.sm : SHADOWS.md} style={style}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        hitSlop={small ? 4 : undefined}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled }}
        style={({ pressed }) => [
          styles.primaryBtn,
          small && styles.primaryBtnSm,
          disabled && styles.disabledBtn,
          pressed && !disabled && styles.pressed,
        ]}
      >
        <Text
          maxFontSizeMultiplier={1.3}
          style={[styles.primaryBtnText, small && styles.primaryBtnTextSm]}
        >
          {label}
        </Text>
        {icon}
      </Pressable>
    </HardShadow>
  );
}

interface SquareIconButtonProps {
  icon: React.ReactNode;
  onPress: () => void;
  accessibilityLabel: string;
  dark?: boolean;
  disabled?: boolean;
}

/** 44x44 square button with 3px border and 3px hard shadow. */
export function SquareIconButton({
  icon,
  onPress,
  accessibilityLabel,
  dark = false,
  disabled = false,
}: SquareIconButtonProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <HardShadow offset={SHADOWS.sm}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled }}
        style={({ pressed }) => [
          styles.sqBtn,
          dark && styles.sqBtnDark,
          disabled && styles.disabledBtn,
          pressed && !disabled && styles.pressed,
        ]}
      >
        {icon}
      </Pressable>
    </HardShadow>
  );
}

interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/** Compact tag/chip matching the original .tag / .chip look with tactile squish physics. */
export function Chip({ label, selected = false, onPress, accessibilityLabel, style }: ChipProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const reducedMotion = useReducedMotion();
  const [pressed, setPressed] = useState(false);
  const scale = useSharedValue(1);
  const prevSelected = useRef(selected);

  useEffect(() => {
    const wasSelected = prevSelected.current;
    prevSelected.current = selected;
    if (reducedMotion || !onPress || !selected || wasSelected) return;
    cancelAnimation(scale);
    scale.set(
      withSequence(
        withTiming(1.05, { duration: 70 }),
        withSpring(1, SPRINGS.snappy)
      )
    );
  }, [selected, reducedMotion, onPress, scale]);

  useEffect(() => {
    if (!onPress) return;
    if (reducedMotion) {
      scale.set(1);
      return;
    }
    scale.set(
      pressed
        ? withTiming(0.93, { duration: DURATIONS.fast })
        : withSpring(1, SPRINGS.snappy)
    );
  }, [pressed, reducedMotion, onPress, scale]);

  useEffect(() => {
    return () => {
      cancelAnimation(scale);
    };
  }, [scale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const content = (
    <View style={[styles.chip, selected && styles.chipSelected, style]}>
      <Text maxFontSizeMultiplier={1.3} style={styles.chipText}>
        {label}
      </Text>
    </View>
  );

  if (!onPress) return content;

  return (
    <Animated.View style={animStyle}>
      <HardShadow offset={SHADOWS.sm}>
        <Pressable
          onPress={onPress}
          onPressIn={() => setPressed(true)}
          onPressOut={() => setPressed(false)}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ?? label}
          accessibilityState={{ selected }}
        >
          {content}
        </Pressable>
      </HardShadow>
    </Animated.View>
  );
}

interface ScreenHeaderProps {
  subtitle: string;
  title: string;
  left?: React.ReactNode;
  right?: React.ReactNode;
  background?: React.ReactNode;
}

/** Top header bar with thick 6px bottom border. */
export function ScreenHeader({ subtitle, title, left, right, background }: ScreenHeaderProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <View style={styles.header}>
      {background}
      {left}
      <View style={styles.headerTitles}>
        <Text maxFontSizeMultiplier={1.3} style={styles.headerSubtitle}>
          {subtitle}
        </Text>
        <Text maxFontSizeMultiplier={1.3} style={styles.headerTitle}>
          {title}
        </Text>
      </View>
      {right}
    </View>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    card: {
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      padding: 16,
    },
    primaryBtn: {
      minHeight: 48,
      paddingHorizontal: 16,
      paddingVertical: 12,
      backgroundColor: theme.accent,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
    },
    primaryBtnSm: {
      minHeight: 44,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    primaryBtnText: {
      fontFamily: FONTS.sansBold,
      fontSize: 16,
      color: theme.onAccent,
      textTransform: 'uppercase',
      letterSpacing: 0.8,
    },
    primaryBtnTextSm: {
      fontSize: 13,
    },
    disabledBtn: {
      opacity: 0.55,
    },
    pressed: {
      transform: [{ translateX: 2 }, { translateY: 2 }],
    },
    sqBtn: {
      width: 44,
      height: 44,
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sqBtnDark: {
      backgroundColor: theme.summaryBg,
    },
    chip: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      backgroundColor: theme.accent,
      borderWidth: BORDERS.tag,
      borderColor: theme.border,
      alignSelf: 'flex-start',
    },
    chipSelected: {
      backgroundColor: theme.accent,
    },
    chipText: {
      fontFamily: FONTS.sansBold,
      fontSize: 12,
      color: theme.onAccent,
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
    header: {
      position: 'relative',
      overflow: 'hidden',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderBottomWidth: BORDERS.headerBottom,
      borderBottomColor: theme.border,
      backgroundColor: theme.bg,
    },
    headerTitles: {
      flex: 1,
      minWidth: 0,
    },
    headerSubtitle: {
      fontFamily: FONTS.sansBold,
      fontSize: 11,
      color: theme.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.8,
    },
    headerTitle: {
      fontFamily: FONTS.sansBold,
      fontSize: 24,
      color: theme.text,
      textTransform: 'uppercase',
      letterSpacing: -0.4,
      lineHeight: 28,
    },
  });
}
