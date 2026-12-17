import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import * as feedback from '../feedback/feedback';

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

const AnimatedPath = Animated.createAnimatedComponent(Path);
const CHECK_PATH_D = 'M 4 10.5 L 8.5 15 L 16 6';
const CHECK_PATH_LENGTH = 24;
const SWIPE_THRESHOLD = 72;
const SWIPE_MAX_X = 104;

interface HabitCardProps {
  habit: Habit;
  done: boolean;
  skipped: boolean;
  note: string;
  streak: number;
  items: string[];
  itemTicks: Record<string, boolean>;
  canRepeat: boolean;
  reordering: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  motionOn: boolean;
  count?: number;
  onStepCount?: (habitId: string, delta: number) => void;
  onToggleNormal: (habitId: string) => void;
  onToggleItem: (habitId: string, itemName: string) => void;
  onToggleSkip: (habitId: string) => void;
  onEditNote: (habit: Habit) => void;
  onMove: (habitId: string, direction: 'up' | 'down') => void;
  onChooseItems: (habitId: string) => void;
  onRepeat: (habitId: string) => void;
  onEdit: (habitId: string) => void;
  onDelete: (habit: Habit) => void;
}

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
  motionOn: boolean;
  small?: boolean;
  theme: ThemeColors;
  styles: ReturnType<typeof createStyles>;
}

const Checkbox = React.memo(function Checkbox({
  checked,
  onPress,
  label,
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
  skipped,
  note,
  streak,
  items,
  itemTicks,
  canRepeat,
  reordering,
  canMoveUp,
  canMoveDown,
  motionOn,
  count = 0,
  onStepCount,
  onToggleNormal,
  onToggleItem,
  onToggleSkip,
  onEditNote,
  onMove,
  onChooseItems,
  onRepeat,
  onEdit,
  onDelete,
}: HabitCardProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => getCardStyles(theme), [theme]);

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

  const translateX = useSharedValue(0);
  const crossedThreshold = useSharedValue(false);

  const fireThresholdHaptic = useCallback(() => {
    feedback.tap();
  }, []);

  const handleSwipeRight = useCallback(() => {
    if (!isItemsHabit) {
      onToggleNormal(habit.id);
    }
  }, [isItemsHabit, onToggleNormal, habit.id]);

  const handleSwipeLeft = useCallback(() => {
    onToggleSkip(habit.id);
  }, [onToggleSkip, habit.id]);

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!reordering)
        .activeOffsetX([-16, 16])
        .failOffsetY([-10, 10])
        .onUpdate((e) => {
          let nextX = e.translationX;
          if (nextX > 0 && isItemsHabit) {
            nextX *= 0.25;
          }
          const clamped = Math.max(-SWIPE_MAX_X, Math.min(SWIPE_MAX_X, nextX));
          translateX.value = clamped;

          const pastRight = !isItemsHabit && clamped >= SWIPE_THRESHOLD;
          const pastLeft = clamped <= -SWIPE_THRESHOLD;
          const nowCrossed = pastRight || pastLeft;
          if (nowCrossed && !crossedThreshold.value) {
            crossedThreshold.value = true;
            runOnJS(fireThresholdHaptic)();
          } else if (!nowCrossed && crossedThreshold.value) {
            crossedThreshold.value = false;
          }
        })
        .onEnd(() => {
          const x = translateX.value;
          crossedThreshold.value = false;
          if (!isItemsHabit && x >= SWIPE_THRESHOLD) {
            runOnJS(handleSwipeRight)();
          } else if (x <= -SWIPE_THRESHOLD) {
            runOnJS(handleSwipeLeft)();
          }
          translateX.value = motionOn ? withSpring(0, SPRINGS.snappy) : 0;
        }),
    [
      reordering,
      isItemsHabit,
      motionOn,
      translateX,
      crossedThreshold,
      fireThresholdHaptic,
      handleSwipeRight,
      handleSwipeLeft,
    ]
  );

  const cardSwipeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const leftRevealStyle = useAnimatedStyle(() => ({
    opacity:
      !isItemsHabit && translateX.value > 8
        ? Math.min(1, translateX.value / SWIPE_THRESHOLD)
        : 0,
  }));

  const rightRevealStyle = useAnimatedStyle(() => ({
    opacity:
      translateX.value < -8 ? Math.min(1, -translateX.value / SWIPE_THRESHOLD) : 0,
  }));

  return (
    <View style={styles.swipeWrap}>
      <View style={styles.swipeUnderlay} pointerEvents="none">
        <Animated.View style={[styles.swipeHintLeft, leftRevealStyle]}>
          <Text style={styles.swipeHintText}>
            {habit.targetCount && habit.targetCount > 1
              ? done
                ? 'RESET'
                : '+1'
              : done
                ? 'UNDO'
                : 'PUNCH OUT'}
          </Text>
        </Animated.View>
        <Animated.View style={[styles.swipeHintRight, rightRevealStyle]}>
          <Text style={styles.swipeHintRightText}>{skipped ? 'UNSKIP' : 'SKIP'}</Text>
        </Animated.View>
      </View>
      <GestureDetector gesture={panGesture}>
        <Animated.View style={cardSwipeStyle}>
          <Card style={styles.card}>
      <View style={styles.headRow}>
        <View style={[styles.iconBox, done && styles.iconBoxDone]}>
          <HabitIcon
            name={habit.icon}
            size={22}
            color={done ? theme.onAccent : theme.text}
          />
        </View>
        <View style={styles.titleCol}>
          <Text style={[styles.habitName, skipped && styles.habitNameSkipped]}>{habit.name}</Text>
          <View style={styles.streakRow}>
            <HabitIcon name="flame" size={14} color={theme.textMuted} />
            <RollingNumber
              value={streak}
              motionOn={motionOn}
              lineHeight={18}
              style={styles.streakText}
            />
            <Text style={styles.streakText}> day streak</Text>
            {habit.weeklyGoal ? (
              <Text style={styles.weeklyGoalTag}> • {habit.weeklyGoal}/WK</Text>
            ) : null}
            {skipped && <Text style={styles.skippedTag}> • SKIPPED</Text>}
          </View>
        </View>
        {reordering ? (
          <>
            <HardShadow offset={2}>
              <Pressable
                onPress={() => onMove(habit.id, 'up')}
                disabled={!canMoveUp}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={`Move ${habit.name} up`}
                accessibilityState={{ disabled: !canMoveUp }}
                style={[styles.smallActionBtn, !canMoveUp && styles.btnDisabled]}
              >
                <Text style={styles.moveGlyph}>↑</Text>
              </Pressable>
            </HardShadow>
            <HardShadow offset={2}>
              <Pressable
                onPress={() => onMove(habit.id, 'down')}
                disabled={!canMoveDown}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={`Move ${habit.name} down`}
                accessibilityState={{ disabled: !canMoveDown }}
                style={[styles.smallActionBtn, !canMoveDown && styles.btnDisabled]}
              >
                <Text style={styles.moveGlyph}>↓</Text>
              </Pressable>
            </HardShadow>
          </>
        ) : (
          <>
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
            {!isItemsHabit && habit.targetCount && habit.targetCount > 1 ? (
              <View style={styles.counterWrap}>
                <HardShadow offset={2}>
                  <Pressable
                    onPress={() => onStepCount?.(habit.id, -1)}
                    disabled={count <= 0}
                    hitSlop={4}
                    accessibilityRole="button"
                    accessibilityLabel={`Decrease ${habit.name} count`}
                    style={[styles.smallActionBtn, count <= 0 && styles.btnDisabled]}
                  >
                    <Text style={styles.moveGlyph}>−</Text>
                  </Pressable>
                </HardShadow>
                <View style={[styles.counterPill, done && styles.counterPillDone]}>
                  <Text style={[styles.counterText, done && styles.counterTextDone]}>
                    {count}/{habit.targetCount}
                  </Text>
                </View>
                <HardShadow offset={2}>
                  <Pressable
                    onPress={() => onStepCount?.(habit.id, 1)}
                    hitSlop={4}
                    accessibilityRole="button"
                    accessibilityLabel={`Increase ${habit.name} count`}
                    style={styles.smallActionBtn}
                  >
                    <Text style={styles.moveGlyph}>+</Text>
                  </Pressable>
                </HardShadow>
              </View>
            ) : !isItemsHabit ? (
              <Checkbox
                checked={done}
                onPress={() => onToggleNormal(habit.id)}
                label={`Mark ${habit.name} as ${done ? 'not done' : 'done'}`}
                motionOn={motionOn}
                theme={theme}
                styles={styles}
              />
            ) : null}
          </>
        )}
      </View>

      {note.length > 0 && (
        <View style={styles.noteRow}>
          <Text style={styles.noteText} numberOfLines={2}>
            {note}
          </Text>
        </View>
      )}

      {isItemsHabit && items.length > 0 && (
        <View style={styles.routineBox}>
          <View style={styles.routineHeader}>
            <Text style={styles.routineHeaderText}>{listTitle}</Text>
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

      {!reordering && (
        <View style={styles.actionsRow}>
          {isItemsHabit && (
            <PrimaryButton
              label={chooseLabel}
              onPress={() => onChooseItems(habit.id)}
              small
              accessibilityLabel={chooseLabel}
            />
          )}
          {isItemsHabit && canRepeat && (
            <PrimaryButton
              label={repeatLabel}
              onPress={() => onRepeat(habit.id)}
              small
              accessibilityLabel={repeatLabel}
            />
          )}
          <HardShadow offset={2}>
            <Pressable
              onPress={() => onToggleSkip(habit.id)}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel={skipped ? `Unskip ${habit.name}` : `Skip ${habit.name} today`}
              accessibilityState={{ selected: skipped }}
              style={[styles.secondaryChip, skipped && styles.secondaryChipOn]}
            >
              <Text style={[styles.secondaryChipText, skipped && styles.secondaryChipTextOn]}>
                {skipped ? 'SKIPPED' : 'SKIP TODAY'}
              </Text>
            </Pressable>
          </HardShadow>
          <HardShadow offset={2}>
            <Pressable
              onPress={() => onEditNote(habit)}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel={note ? `Edit note for ${habit.name}` : `Add note for ${habit.name}`}
              style={[styles.secondaryChip, note.length > 0 && styles.secondaryChipOn]}
            >
              <Text
                style={[styles.secondaryChipText, note.length > 0 && styles.secondaryChipTextOn]}
              >
                {note ? 'EDIT NOTE' : '+ NOTE'}
              </Text>
            </Pressable>
          </HardShadow>
        </View>
      )}
          </Card>
        </Animated.View>
      </GestureDetector>
    </View>
  );
});

const styleCache = new WeakMap<ThemeColors, ReturnType<typeof createStyles>>();

function getCardStyles(theme: ThemeColors) {
  let cached = styleCache.get(theme);
  if (!cached) {
    cached = createStyles(theme);
    styleCache.set(theme, cached);
  }
  return cached;
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    swipeWrap: {
      marginBottom: 12,
      position: 'relative',
    },
    swipeUnderlay: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      backgroundColor: theme.surfaceAlt,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
    },
    swipeHintLeft: {
      backgroundColor: theme.accent,
      borderWidth: BORDERS.tag,
      borderColor: theme.border,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    swipeHintRight: {
      backgroundColor: theme.summaryBg,
      borderWidth: BORDERS.tag,
      borderColor: theme.border,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    swipeHintText: {
      fontFamily: FONTS.sansBold,
      fontSize: 11,
      letterSpacing: 0.8,
      color: theme.onAccent,
    },
    swipeHintRightText: {
      fontFamily: FONTS.sansBold,
      fontSize: 11,
      letterSpacing: 0.8,
      color: theme.summaryText,
    },
    weeklyGoalTag: {
      fontFamily: FONTS.monoBold,
      fontSize: 11,
      color: theme.accent,
      letterSpacing: 0.4,
    },
    card: {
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
    habitNameSkipped: {
      opacity: 0.6,
    },
    skippedTag: {
      fontFamily: FONTS.monoBold,
      fontSize: 11,
      color: theme.textMuted,
    },
    btnDisabled: {
      opacity: 0.4,
    },
    moveGlyph: {
      fontFamily: FONTS.sansBold,
      fontSize: 18,
      color: theme.text,
    },
    noteRow: {
      marginTop: 10,
      paddingHorizontal: 10,
      paddingVertical: 6,
      backgroundColor: theme.surfaceAlt,
      borderLeftWidth: BORDERS.standard,
      borderLeftColor: theme.accent,
    },
    noteText: {
      fontFamily: FONTS.mono,
      fontSize: 12,
      lineHeight: 17,
      color: theme.text,
    },
    secondaryChip: {
      minHeight: 40,
      paddingHorizontal: 10,
      paddingVertical: 8,
      backgroundColor: theme.surfaceAlt,
      borderWidth: BORDERS.tag,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryChipOn: {
      backgroundColor: theme.summaryBg,
    },
    secondaryChipText: {
      fontFamily: FONTS.sansBold,
      fontSize: 11,
      letterSpacing: 0.6,
      color: theme.text,
    },
    secondaryChipTextOn: {
      color: theme.summaryText,
    },
    counterWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    counterPill: {
      minWidth: 44,
      height: 36,
      paddingHorizontal: 6,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.surfaceAlt,
      borderWidth: BORDERS.tag,
      borderColor: theme.border,
    },
    counterPillDone: {
      backgroundColor: theme.accent,
    },
    counterText: {
      fontFamily: FONTS.monoBold,
      fontSize: 12,
      color: theme.text,
    },
    counterTextDone: {
      color: theme.onAccent,
    },
  });
}
