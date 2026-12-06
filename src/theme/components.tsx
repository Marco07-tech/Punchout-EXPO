import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { HardShadow } from './HardShadow';
import { BORDERS, COLORS, FONTS, SHADOWS } from './tokens';

interface CardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  shadowOffset?: number;
}

/** White card with 3px ink border, zero radius, and hard offset shadow. */
export function Card({ children, style, shadowOffset = SHADOWS.lg }: CardProps) {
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

/** Blue brutalist action button with 3px ink border and hard shadow. */
export function PrimaryButton({
  label,
  onPress,
  disabled = false,
  small = false,
  icon,
  accessibilityLabel,
  style,
}: PrimaryButtonProps) {
  return (
    <HardShadow offset={small ? SHADOWS.sm : SHADOWS.md} style={style}>
      <Pressable
        onPress={onPress}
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

/** 44x44 square button with 3px ink border and 3px hard shadow. */
export function SquareIconButton({
  icon,
  onPress,
  accessibilityLabel,
  dark = false,
  disabled = false,
}: SquareIconButtonProps) {
  return (
    <HardShadow offset={SHADOWS.sm}>
      <Pressable
        onPress={onPress}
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

/** Compact tag/chip matching the original .tag / .chip look. */
export function Chip({ label, selected = false, onPress, accessibilityLabel, style }: ChipProps) {
  const content = (
    <View style={[styles.chip, selected && styles.chipSelected, style]}>
      <Text maxFontSizeMultiplier={1.3} style={styles.chipText}>
        {label}
      </Text>
    </View>
  );

  if (!onPress) return content;

  return (
    <HardShadow offset={SHADOWS.sm}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
      >
        {content}
      </Pressable>
    </HardShadow>
  );
}

interface ScreenHeaderProps {
  subtitle: string;
  title: string;
  left?: React.ReactNode;
  right?: React.ReactNode;
}

/** Top header bar with thick 6px ink bottom border. */
export function ScreenHeader({ subtitle, title, left, right }: ScreenHeaderProps) {
  return (
    <View style={styles.header}>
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

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.white,
    borderWidth: BORDERS.standard,
    borderColor: COLORS.ink,
    padding: 16,
  },
  primaryBtn: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: COLORS.blue,
    borderWidth: BORDERS.standard,
    borderColor: COLORS.ink,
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
    color: COLORS.ink,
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
    backgroundColor: COLORS.white,
    borderWidth: BORDERS.standard,
    borderColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sqBtnDark: {
    backgroundColor: COLORS.ink,
  },
  chip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: COLORS.blue,
    borderWidth: BORDERS.tag,
    borderColor: COLORS.ink,
    alignSelf: 'flex-start',
  },
  chipSelected: {
    backgroundColor: COLORS.blue,
  },
  chipText: {
    fontFamily: FONTS.sansBold,
    fontSize: 12,
    color: COLORS.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: BORDERS.headerBottom,
    borderBottomColor: COLORS.ink,
    backgroundColor: COLORS.paper,
  },
  headerTitles: {
    flex: 1,
    minWidth: 0,
  },
  headerSubtitle: {
    fontFamily: FONTS.sansBold,
    fontSize: 11,
    color: COLORS.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  headerTitle: {
    fontFamily: FONTS.sansBold,
    fontSize: 24,
    color: COLORS.ink,
    textTransform: 'uppercase',
    letterSpacing: -0.4,
    lineHeight: 28,
  },
});
