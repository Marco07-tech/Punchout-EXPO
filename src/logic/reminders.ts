import type { DateKey, Habit, HabitCategory } from '../types';
import { keyOf, pad2, weekdayOf } from './dates';

/** Return true for categories that use repeating interval reminders. */
export function isIntervalCat(category: HabitCategory | string): boolean {
  return category === 'Water' || category === 'Break from screen';
}

/**
 * Compute reminder slot keys ("YYYY-MM-DD-HH:MM") for an interval habit on `now`'s date.
 * Returns [] if not an interval category, step < 15 minutes, or not scheduled on that weekday.
 */
export function computeNextSlots(habit: Habit, dateOrNow: Date | DateKey): string[] {
  if (!habit || !isIntervalCat(habit.category)) return [];

  const step =
    (Number(habit.intervalNum) || 1) * ((habit.intervalUnit || 'hours') === 'hours' ? 60 : 1);
  if (step < 15) return [];

  const date = typeof dateOrNow === 'string' ? dateOrNow : keyOf(dateOrNow);
  const wd = weekdayOf(date);
  if (!habit.days.includes(wd)) return [];

  const [fromH, fromM] = (habit.windowFrom || '09:00').split(':').map(Number);
  const [toH, toM] = (habit.windowTo || '21:00').split(':').map(Number);
  const start = fromH * 60 + fromM;
  const end = toH * 60 + toM;

  const slots: string[] = [];
  for (let m = start; m <= end; m += step) {
    slots.push(`${date}-${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`);
  }
  return slots;
}
