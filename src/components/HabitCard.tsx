import React, { useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import type { ComicEffects } from '../logic/comic';
import {
  BORDERS,
  Card,
  FONTS,
  HabitIcon,
  HardShadow,
  PrimaryButton,
  useTheme,
  type ThemeColors,
} from '../theme';
import {
  CHECK_DRAW_MS,
  DURATIONS,
  EASINGS,
  SPRINGS,
  TICK_SCALE_DOWN,
  TICK_SCALE_UP,
} from '../theme/motion';
import type { Habit } from '../types';
import { RollingNumber } from './RollingNumber';
import { Burst, CaptionLabel, HalftoneCorner } from './comic';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const CHECK_PATH_D = 'M 4 10.5 L 8.5 15 L 16 6';
const CHECK_PATH_LENGTH = 24;

interface HabitCardProps {
  habit: Habit;
  done: boolean;
  streak: number;
  items: string[];
  itemTicks: Record<string, boolean>;
  canRepeat: boolean;
  effects: ComicEffects;
  motionOn: boolean;
  onToggleNormal: (habitId: string) => void;
  onToggleItem: (habitId: string, itemName: string) => void;
  onChooseItems: (habitId: string) => void;
  onRepeat: (habitId: string) => void;
  onEdit: (habitId: string) => void;
  onDelete: (habit: Habit) => void;
}

function TickPop({ checked, enabled }: { checked: boolean; enabled: boolean }) {
  const prevRef = useRef(checked);
  const scale = useSharedValue(1);
  const opacity = useSharedValue(0);

  useEffect(() => {
    const wasChecked = prevRef.current;
    prevRef.current = checked;
    if (!enabled || !checked || wasChecked) {
      return;
    }
    cancelAnimation(scale);
    cancelAnimation(opacity);
    scale.value = 0.3;
    opacity.value = 1;
    scale.value = withSequence(
      withTiming(1.2, { duration: 110 }),
      withTiming(1.0, { duration: 150 })
    );
    opacity.value = withTiming(0, { duration: 260 });
  }, [checked, enabled, scale, opacity]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  if (!enabled) return null;

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[tickPopStyles.overlay, animStyle]}
    >
      <Burst size={44} points={9} jitter={0.08} seed="tick" />
    </Animated.View>
  );
}

const tickPopStyles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

interface CheckVisualProps {
  checked: boolean;
  motionOn: boolean;
  small?: boolean;
  theme: ThemeColors;
  styles: ReturnType<typeof createStyles>;
}

const AnimatedCheckVisual = React.memo(function AnimatedCheckVisual({
  checked,
  motionOn,
  small = false,
  theme,
  styles,
}: CheckVisualProps) {
  const prevRef = useRef(checked);
  const boxScale = useSharedValue(1);
  const checkProgress = useSharedValue(checked ? 1 : 0);
  const checkOpacity = useSharedValue(checked ? 1 : 0);

  useEffect(() => {
    const wasChecked = prevRef.current;
    prevRef.current = checked;

    if (!motionOn) {
      cancelAnimation(boxScale);
      cancelAnimation(checkProgress);
      cancelAnimation(checkOpacity);
      boxScale.value = 1;
      checkProgress.value = checked ? 1 : 0;
      checkOpacity.value = checked ? 1 : 0;
      return;
    }

    if (checked && !wasChecked) {
      cancelAnimation(boxScale);
      cancelAnimation(checkProgress);
      cancelAnimation(checkOpacity);
      boxScale.value = withSequence(
        withTiming(TICK_SCALE_DOWN, { duration: 60 }),
        withTiming(TICK_SCALE_UP, { duration: 80, easing: EASINGS.easeOut }),
        withSpring(1, SPRINGS.snappy)
      );
      checkOpacity.value = 1;
      checkProgress.value = 0;
      checkProgress.value = withTiming(1, {
        duration: CHECK_DRAW_MS,
        easing: EASINGS.easeOut,
      });
    } else if (!checked && wasChecked) {
      cancelAnimation(boxScale);
      cancelAnimation(checkProgress);
      cancelAnimation(checkOpacity);
      boxScale.value = 1;
      checkOpacity.value = withTiming(0, { duration: DURATIONS.fast });
    }
  }, [checked, motionOn, boxScale, checkProgress, checkOpacity]);

  useEffect(() => {
    return () => {
      cancelAnimation(boxScale);
      cancelAnimation(checkProgress);
      cancelAnimation(checkOpacity);
    };
  }, [boxScale, checkProgress, checkOpacity]);

  const boxAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: boxScale.value }],
  }));

  const svgAnimStyle = useAnimatedStyle(() => ({
    opacity: checkOpacity.value,
  }));

  const pathAnimProps = useAnimatedProps(() => ({
    strokeDashoffset: CHECK_PATH_LENGTH * (1 - checkProgress.value),
  }));

  const svgSize = small ? 16 : 20;

  return (
    <Animated.View
      style={[
        styles.checkBox,
        small && styles.checkBoxSmall,
        checked && styles.checkBoxChecked,
        boxAnimStyle,
      ]}
    >
      <Animated.View style={svgAnimStyle} pointerEvents="none">
        <Svg width={svgSize} height={svgSize} viewBox="0 0 20 20">
          <AnimatedPath
            d={CHECK_PATH_D}
            fill="none"
            stroke={theme.onAccent}
            strokeWidth={3}
            strokeLinecap="square"
            strokeLinejoin="miter"
            strokeDasharray={CHECK_PATH_LENGTH}
            animatedProps={pathAnimProps}
          />
        </Svg>
      </Animated.View>
    </Animated.View>
  );
});

interface CheckboxProps {
  checked: boolean;
  onPress: () => void;
  label: string;
  tickPopEnabled: boolean;
  motionOn: boolean;
  small?: boolean;
  theme: ThemeColors;
  styles: ReturnType<typeof createStyles>;
}

const Checkbox = React.memo(function Checkbox({
  checked,
  onPress,
  label,
  tickPopEnabled,
  motionOn,
  small = false,
  theme,
  styles,
}: CheckboxProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      hitSlop={4}
      style={styles.checkHitArea}
    >
      <TickPop checked={checked} enabled={tickPopEnabled && motionOn} />
      <AnimatedCheckVisual
        checked={checked}
        motionOn={motionOn}
        small={small}
        theme={theme}
        styles={styles}
      />
    </Pressable>
  );
});

/** Card for one scheduled habit on the Today screen. */
export const HabitCard = React.memo(function HabitCard({
  habit,
  done,
  streak,
  items,
  itemTicks,
  canRepeat,
  effects,
  motionOn,
  onToggleNormal,
  onToggleItem,
  onChooseItems,
  onRepeat,
  onEdit,
  onDelete,
}: HabitCardProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const isItemsHabit = habit.type === 'gym' || habit.type === 'items';
  const isStudy = habit.type === 'items';
  const tickedCount = items.filter((n) => itemTicks[n] === true).length;

  const chooseLabel = items.length
    ? isStudy
      ? 'Edit today’s topics'
      : 'Edit today’s exercises'
    : isStudy
      ? 'Choose today’s topics'
      : 'Choose today’s exercises';
  const repeatLabel = isStudy ? 'Repeat last topics' : 'Repeat last workout';
  const listTitle = isStudy ? 'Topic checklist' : 'Routine checklist';

  return (
    <Card style={styles.card} hatched={effects.hatchShadows}>
      {effects.cardHalftone && (
        <HalftoneCorner corner="tr" step={9} maxRadius={2.6} reach={95} />
      )}
      <View style={styles.headRow}>
        <View style={[styles.iconBox, done && styles.iconBoxDone]}>
          <HabitIcon
            name={habit.icon}
            size={22}
            color={done ? theme.onAccent : theme.text}
          />
        </View>
        <View style={styles.titleCol}>
          <Text style={styles.habitName}>{habit.name}</Text>
          <View style={styles.streakRow}>
            <HabitIcon name="flame" size={14} color={theme.textMuted} />
            <RollingNumber
              value={streak}
              motionOn={motionOn}
              lineHeight={18}
              style={styles.streakText}
            />
            <Text style={styles.streakText}> day streak</Text>
          </View>
        </View>
        <HardShadow offset={2}>
          <Pressable
            onPress={() => onEdit(habit.id)}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={`Edit ${habit.name}`}
            style={styles.smallActionBtn}
          >
            <HabitIcon name="pencil" size={16} />
          </Pressable>
        </HardShadow>
        <HardShadow offset={2}>
          <Pressable
            onPress={() => onDelete(habit)}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={`Delete ${habit.name}`}
            style={styles.smallActionBtn}
          >
            <HabitIcon name="trash" size={16} />
          </Pressable>
        </HardShadow>
        {!isItemsHabit && (
          <Checkbox
            checked={done}
            onPress={() => onToggleNormal(habit.id)}
            label={`Mark ${habit.name} as ${done ? 'not done' : 'done'}`}
            tickPopEnabled={effects.tickPop}
            motionOn={motionOn}
            theme={theme}
            styles={styles}
          />
        )}
      </View>

      {isItemsHabit && items.length > 0 && (
        <View style={styles.routineBox}>
          <View style={styles.routineHeader}>
            {effects.captionLabels ? (
              <CaptionLabel label={listTitle} />
            ) : (
              <Text style={styles.routineHeaderText}>{listTitle}</Text>
            )}
            <Text style={styles.routineHeaderText}>
              {tickedCount}/{items.length} active
            </Text>
          </View>
          {items.map((itemName) => {
            const checked = itemTicks[itemName] === true;
            return (
              <HardShadow key={itemName} offset={2} style={styles.itemRowShadow}>
                <Pressable
                  onPress={() => onToggleItem(habit.id, itemName)}
                  accessibilityRole="checkbox"
                  accessibilityLabel={`${itemName} for ${habit.name}`}
                  accessibilityState={{ checked }}
                  style={styles.itemRow}
                >
                  <Text style={styles.itemName}>{itemName}</Text>
                  <View style={styles.itemCheckWrap}>
                    <TickPop checked={checked} enabled={effects.tickPop && motionOn} />
                    <AnimatedCheckVisual
                      checked={checked}
                      motionOn={motionOn}
                      small
                      theme={theme}
                      styles={styles}
                    />
                  </View>
                </Pressable>
              </HardShadow>
            );
          })}
        </View>
      )}

      {isItemsHabit && (
        <View style={styles.actionsRow}>
          <PrimaryButton
            label={chooseLabel}
            onPress={() => onChooseItems(habit.id)}
            small
            accessibilityLabel={chooseLabel}
          />
          {canRepeat && (
            <PrimaryButton
              label={repeatLabel}
              onPress={() => onRepeat(habit.id)}
              small
              accessibilityLabel={repeatLabel}
            />
          )}
        </View>
      )}
    </Card>
  );
});

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    card: {
      marginBottom: 12,
      overflow: 'hidden',
    },
    headRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 10,
    },
    iconBox: {
      width: 48,
      height: 48,
      backgroundColor: theme.surfaceAlt,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconBoxDone: {
      backgroundColor: theme.accent,
    },
    titleCol: {
      flex: 1,
      minWidth: 120,
    },
    habitName: {
      fontFamily: FONTS.sansBold,
      fontSize: 18,
      color: theme.text,
      textTransform: 'uppercase',
      lineHeight: 22,
    },
    streakRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginTop: 2,
    },
    streakText: {
      fontFamily: FONTS.mono,
      fontSize: 13,
      color: theme.textMuted,
    },
    checkHitArea: {
      minWidth: 44,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    itemCheckWrap: {
      width: 24,
      height: 24,
      alignItems: 'center',
      justifyContent: 'center',
    },
    smallActionBtn: {
      width: 44,
      height: 44,
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkBox: {
      width: 28,
      height: 28,
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkBoxSmall: {
      width: 24,
      height: 24,
    },
    checkBoxChecked: {
      backgroundColor: theme.accent,
    },
    checkMark: {
      fontFamily: FONTS.sansBold,
      fontSize: 18,
      color: theme.onAccent,
      lineHeight: 20,
    },
    checkMarkSmall: {
      fontSize: 15,
      lineHeight: 17,
    },
    routineBox: {
      marginTop: 14,
      padding: 12,
      backgroundColor: theme.surfaceAlt,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
    },
    routineHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingBottom: 8,
      marginBottom: 8,
      borderBottomWidth: BORDERS.standard,
      borderBottomColor: theme.divider,
    },
    routineHeaderText: {
      fontFamily: FONTS.sansBold,
      fontSize: 11,
      color: theme.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
    itemRowShadow: {
      marginTop: 6,
    },
    itemRow: {
      minHeight: 44,
      paddingHorizontal: 12,
      paddingVertical: 8,
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    itemName: {
      flex: 1,
      fontFamily: FONTS.sansBold,
      fontSize: 14,
      color: theme.text,
    },
    actionsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 12,
    },
  });
}
