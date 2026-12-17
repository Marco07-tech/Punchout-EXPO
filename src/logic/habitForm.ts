import type {
  DateKey,
  Habit,
  HabitCategory,
  IntervalUnit,
  Store,
} from '../types';
import { weekdayOf } from './dates';
import { isIntervalCat } from './reminders';
import { catIcon, catType, fixHabit, MAX_HABITS } from './store';

export interface HabitFormValues {
  name: string;
  category: HabitCategory;
  days: number[];
  reminder: string;
  intervalNum: string;
  intervalUnit: IntervalUnit;
  windowFrom: string;
  windowTo: string;
  alarm: boolean;
  archived?: boolean;
  targetCount?: string;
  weeklyGoal?: number;
}

/** Return initial form values for creating a new habit. */
export function defaultFormValues(): HabitFormValues {
  return {
    name: 'Water',
    category: 'Water',
    days: [],
    reminder: '07:15',
    intervalNum: '1',
    intervalUnit: 'hours',
    windowFrom: '09:00',
    windowTo: '21:00',
    alarm: false,
    targetCount: '1',
    weeklyGoal: undefined,
  };
}

/** Pre-fill form values from an existing habit for editing. */
export function formFromHabit(habit: Habit): HabitFormValues {
  return {
    name: habit.name,
    category: habit.category,
    days: [...habit.days],
    reminder: habit.reminder || '07:15',
    intervalNum: String(habit.intervalNum || 1),
    intervalUnit: habit.intervalUnit || 'hours',
    windowFrom: habit.windowFrom || '09:00',
    windowTo: habit.windowTo || '21:00',
    alarm: isIntervalCat(habit.category) ? false : Boolean(habit.alarm),
    archived: habit.archived === true,
    targetCount: habit.targetCount && habit.targetCount > 1 ? String(habit.targetCount) : '1',
    weeklyGoal: habit.weeklyGoal,
  };
}

/**
 * Apply category selection rules:
 * - If the current name is empty or matches `lastAutoName`, auto-fill with the new category
 *   (or clear for "Custom"). Otherwise keep the user's typed name.
 * - Switching to Water sets 1 hour; switching to Break from screen sets 30 minutes.
 */
export function applyCategoryChange(
  values: HabitFormValues,
  newCategory: HabitCategory,
  lastAutoName: string
): { values: HabitFormValues; lastAutoName: string } {
  const current = values.name.trim();
  let nextName = values.name;
  let nextLastAuto = lastAutoName;

  if (current === '' || current === lastAutoName) {
    if (newCategory !== 'Custom') {
      nextName = newCategory;
      nextLastAuto = newCategory;
    } else {
      nextName = '';
      nextLastAuto = '';
    }
  } else if (newCategory !== 'Custom') {
    nextLastAuto = newCategory;
  }

  let nextIntervalNum = values.intervalNum;
  let nextIntervalUnit = values.intervalUnit;

  if (newCategory === 'Water') {
    nextIntervalNum = '1';
    nextIntervalUnit = 'hours';
  } else if (newCategory === 'Break from screen') {
    nextIntervalNum = '30';
    nextIntervalUnit = 'minutes';
  }

  return {
    values: {
      ...values,
      category: newCategory,
      name: nextName,
      intervalNum: nextIntervalNum,
      intervalUnit: nextIntervalUnit,
      alarm: isIntervalCat(newCategory) ? false : values.alarm,
    },
    lastAutoName: nextLastAuto,
  };
}

/** Validate habit form values and return an error message or null if valid. */
export function validateHabitForm(
  values: HabitFormValues,
  existingHabitCount: number,
  isEditing: boolean
): string | null {
  if (!values.name.trim()) {
    return 'Please enter a habit name.';
  }
  if (values.days.length === 0) {
    return 'Select at least one day.';
  }
  if (isIntervalCat(values.category)) {
    const mins = (Number(values.intervalNum) || 0) * (values.intervalUnit === 'hours' ? 60 : 1);
    if (mins < 15) {
      return 'Interval must be at least 15 minutes.';
    }
  }
  if (!isEditing && existingHabitCount >= MAX_HABITS) {
    return 'Maximum of 100 habits reached.';
  }
  return null;
}

/** Build a new Habit from validated form values, passing through `fixHabit`. */
export function buildNewHabit(
  values: HabitFormValues,
  today: DateKey,
  generateId: () => string
): Habit {
  const id = generateId();
  const raw = {
    id,
    name: values.name.trim().slice(0, 100),
    icon: catIcon(values.category),
    category: values.category,
    type: catType(values.category),
    days: values.days,
    reminder: values.reminder || '07:15',
    intervalNum: Number(values.intervalNum) || 1,
    intervalUnit: values.intervalUnit,
    windowFrom: values.windowFrom || '09:00',
    windowTo: values.windowTo || '21:00',
    createdAt: today,
    alarm: values.alarm,
    targetCount: values.targetCount ? Number(values.targetCount) : undefined,
    weeklyGoal: values.weeklyGoal,
  };
  return fixHabit(raw, today, () => id) as Habit;
}

/** Apply form edits to an existing habit while keeping its id and createdAt. */
export function applyHabitEdit(habit: Habit, values: HabitFormValues): Habit {
  const raw = {
    id: habit.id,
    name: values.name.trim().slice(0, 100),
    icon: catIcon(values.category),
    category: values.category,
    type: catType(values.category),
    days: values.days,
    reminder: values.reminder || '07:15',
    intervalNum: Number(values.intervalNum) || 1,
    intervalUnit: values.intervalUnit,
    windowFrom: values.windowFrom || '09:00',
    windowTo: values.windowTo || '21:00',
    createdAt: habit.createdAt,
    alarm: values.alarm,
    archived: values.archived ?? habit.archived,
    targetCount: values.targetCount ? Number(values.targetCount) : undefined,
    weeklyGoal: values.weeklyGoal,
  };
  return fixHabit(raw, habit.createdAt, () => habit.id) as Habit;
}

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/**
 * Return the banner message when a saved habit is not scheduled today,
 * or null if it is due today.
 */
export function savedMessage(days: number[], today: DateKey): string | null {
  const todayWd = weekdayOf(today);
  if (days.includes(todayWd)) return null;
  const dayList = days
    .slice()
    .sort((a, b) => a - b)
    .map((d) => DAY_NAMES[d])
    .join(', ');
  return `Saved. Scheduled for ${dayList}. Not due today.`;
}

/** Return a new store with `habitId` removed from `habits`, leaving `log` intact. */
export function deleteHabitFromStore(store: Store, habitId: string): Store {
  return {
    ...store,
    habits: store.habits.filter((h) => h.id !== habitId),
  };
}
