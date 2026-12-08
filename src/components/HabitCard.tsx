import React, { useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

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
import type { Habit } from '../types';
import { Burst, CaptionLabel, HalftoneCorner } from './comic';

interface HabitCardProps {
  habit: Habit;
  done: boolean;
  streak: number;
  items: string[];
  itemTicks: Record<string, boolean>;
  canRepeat: boolean;
  effects: ComicEffects;
  onToggleNormal: () => void;
  onToggleItem: (itemName: string) => void;
  onChooseItems: () => void;
  onRepeat: () => void;
  onEdit: () => void;
  onDelete: () => void;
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

interface CheckboxProps {
  checked: boolean;
  onPress: () => void;
  label: string;
  tickPopEnabled: boolean;
  small?: boolean;
  styles: ReturnType<typeof createStyles>;
}

function Checkbox({
  checked,
  onPress,
  label,
  tickPopEnabled,
  small = false,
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
      <TickPop checked={checked} enabled={tickPopEnabled} />
      <View
        style={[
          styles.checkBox,
          small && styles.checkBoxSmall,
          checked && styles.checkBoxChecked,
        ]}
      >
        {checked && <Text style={[styles.checkMark, small && styles.checkMarkSmall]}>✓</Text>}
      </View>
    </Pressable>
  );
}

/** Card for one scheduled habit on the Today screen. */
export function HabitCard({
  habit,
  done,
  streak,
  items,
  itemTicks,
  canRepeat,
  effects,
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
            <Text style={styles.streakText}>{streak} day streak</Text>
          </View>
        </View>
        <HardShadow offset={2}>
          <Pressable
            onPress={onEdit}
            accessibilityRole="button"
            accessibilityLabel={`Edit ${habit.name}`}
            style={styles.smallActionBtn}
          >
            <HabitIcon name="pencil" size={16} />
          </Pressable>
        </HardShadow>
        <HardShadow offset={2}>
          <Pressable
            onPress={onDelete}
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
            onPress={onToggleNormal}
            label={`Mark ${habit.name} as ${done ? 'not done' : 'done'}`}
            tickPopEnabled={effects.tickPop}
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
                  onPress={() => onToggleItem(itemName)}
                  accessibilityRole="checkbox"
                  accessibilityLabel={`${itemName} for ${habit.name}`}
                  accessibilityState={{ checked }}
                  style={styles.itemRow}
                >
                  <Text style={styles.itemName}>{itemName}</Text>
                  <View style={styles.itemCheckWrap}>
                    <TickPop checked={checked} enabled={effects.tickPop} />
                    <View
                      style={[
                        styles.checkBox,
                        styles.checkBoxSmall,
                        checked && styles.checkBoxChecked,
                      ]}
                    >
                      {checked && (
                        <Text style={[styles.checkMark, styles.checkMarkSmall]}>✓</Text>
                      )}
                    </View>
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
            onPress={onChooseItems}
            small
            accessibilityLabel={chooseLabel}
          />
          {canRepeat && (
            <PrimaryButton
              label={repeatLabel}
              onPress={onRepeat}
              small
              accessibilityLabel={repeatLabel}
            />
          )}
        </View>
      )}
    </Card>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    card: {
      marginBottom: 12,
      overflow: 'hidden',
    },
    headRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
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
      minWidth: 0,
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
