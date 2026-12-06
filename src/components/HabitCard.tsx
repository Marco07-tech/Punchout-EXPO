import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  BORDERS,
  COLORS,
  Card,
  FONTS,
  HabitIcon,
  HardShadow,
  PrimaryButton,
  SHADOWS,
} from '../theme';
import type { Habit } from '../types';

interface HabitCardProps {
  habit: Habit;
  done: boolean;
  streak: number;
  items: string[];
  itemTicks: Record<string, boolean>;
  canRepeat: boolean;
  onToggleNormal: () => void;
  onToggleItem: (itemName: string) => void;
  onChooseItems: () => void;
  onRepeat: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

interface CheckboxProps {
  checked: boolean;
  onPress: () => void;
  label: string;
  small?: boolean;
}

function Checkbox({ checked, onPress, label, small = false }: CheckboxProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      hitSlop={4}
      style={styles.checkHitArea}
    >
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
  onToggleNormal,
  onToggleItem,
  onChooseItems,
  onRepeat,
  onEdit,
  onDelete,
}: HabitCardProps) {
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
    <Card style={styles.card}>
      <View style={styles.headRow}>
        <View style={[styles.iconBox, done && styles.iconBoxDone]}>
          <HabitIcon name={habit.icon} size={22} />
        </View>
        <View style={styles.titleCol}>
          <Text style={styles.habitName}>{habit.name}</Text>
          <View style={styles.streakRow}>
            <HabitIcon name="flame" size={14} />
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
          />
        )}
      </View>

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
                  onPress={() => onToggleItem(itemName)}
                  accessibilityRole="checkbox"
                  accessibilityLabel={`${itemName} for ${habit.name}`}
                  accessibilityState={{ checked }}
                  style={styles.itemRow}
                >
                  <Text style={styles.itemName}>{itemName}</Text>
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

const styles = StyleSheet.create({
  card: {
    marginBottom: 12,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBox: {
    width: 48,
    height: 48,
    backgroundColor: COLORS.paper,
    borderWidth: BORDERS.standard,
    borderColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBoxDone: {
    backgroundColor: COLORS.blue,
  },
  titleCol: {
    flex: 1,
    minWidth: 0,
  },
  habitName: {
    fontFamily: FONTS.sansBold,
    fontSize: 18,
    color: COLORS.ink,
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
    color: COLORS.ink,
  },
  checkHitArea: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallActionBtn: {
    width: 44,
    height: 44,
    backgroundColor: COLORS.white,
    borderWidth: BORDERS.standard,
    borderColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBox: {
    width: 28,
    height: 28,
    backgroundColor: COLORS.white,
    borderWidth: BORDERS.standard,
    borderColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBoxSmall: {
    width: 24,
    height: 24,
  },
  checkBoxChecked: {
    backgroundColor: COLORS.blue,
  },
  checkMark: {
    fontFamily: FONTS.sansBold,
    fontSize: 18,
    color: COLORS.ink,
    lineHeight: 20,
  },
  checkMarkSmall: {
    fontSize: 15,
    lineHeight: 17,
  },
  routineBox: {
    marginTop: 14,
    padding: 12,
    backgroundColor: COLORS.paper,
    borderWidth: BORDERS.standard,
    borderColor: COLORS.ink,
  },
  routineHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: 8,
    marginBottom: 8,
    borderBottomWidth: BORDERS.standard,
    borderBottomColor: COLORS.divider,
  },
  routineHeaderText: {
    fontFamily: FONTS.sansBold,
    fontSize: 11,
    color: COLORS.ink,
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
    backgroundColor: COLORS.white,
    borderWidth: BORDERS.standard,
    borderColor: COLORS.ink,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  itemName: {
    flex: 1,
    fontFamily: FONTS.sansBold,
    fontSize: 14,
    color: COLORS.ink,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
});
