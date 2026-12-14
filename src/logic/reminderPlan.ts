import { messageFor } from '../notifications/messages';
import type { DateKey, Habit, Store } from '../types';
import { addDays, keyOf, parseKey, weekdayOf } from './dates';
import { computeNextSlots, isIntervalCat } from './reminders';
import { isHabitDone, isValidTime } from './store';

export interface PlannedNotification {
  id: string;
  kind: 'habit' | 'alarm';
  habitId: string;
  title: string;
  body: string;
  fireAt: Date;
  alarm: boolean;
  channelId: 'alarm-loud-v1' | 'alarm-soft-v1' | null;
}

/**
 * Return the Android alarm channel id for `habit`, or null if alarm is off
 * or the habit is an interval category (Water, Break from screen).
 */
export function alarmChannelFor(habit: Habit): 'alarm-loud-v1' | 'alarm-soft-v1' | null {
  if (!habit.alarm || isIntervalCat(habit.category)) {
    return null;
  }
  if (habit.type === 'gym' || habit.type === 'items') {
    return 'alarm-loud-v1';
  }
  return 'alarm-soft-v1';
}

export interface PlanOptions {
  horizonDays?: number;
  cap?: number;
  minLeadMs?: number;
}

const DEFAULT_HORIZON_DAYS = 7;
export const HABIT_REMINDER_CAP = 44;
const DEFAULT_MIN_LEAD_MS = 30_000;

/**
 * Return the "HH:MM" notification times for `habit` on `dateKey`.
 * Returns [] if the date is before `habit.createdAt` or the habit is not scheduled that weekday.
 */
export function slotTimesFor(habit: Habit, dateKey: DateKey): string[] {
  if (!habit) return [];
  if (dateKey < habit.createdAt) return [];
  if (!habit.days.includes(weekdayOf(dateKey))) return [];

  if (isIntervalCat(habit.category)) {
    return computeNextSlots(habit, dateKey).map((slot) => slot.slice(11));
  }

  return isValidTime(habit.reminder) ? [habit.reminder] : [];
}

/**
 * Plan local habit notifications for today and the next `horizonDays - 1` days.
 * Skips today's slots for habits already done today, requires at least `minLeadMs`
 * lead time, sorts by time (ties broken by habit order), and caps at `cap` (default 44).
 */
export function planNotifications(
  store: Store,
  now: Date,
  options: PlanOptions = {}
): PlannedNotification[] {
  const horizonDays = options.horizonDays ?? DEFAULT_HORIZON_DAYS;
  const cap = options.cap ?? HABIT_REMINDER_CAP;
  const minLeadMs = options.minLeadMs ?? DEFAULT_MIN_LEAD_MS;

  if (store.habits.length === 0 || horizonDays <= 0 || cap <= 0) {
    return [];
  }

  const today = keyOf(now);
  const minFireMs = now.getTime() + minLeadMs;

  interface SortableItem {
    item: PlannedNotification;
    habitIndex: number;
  }

  const collected: SortableItem[] = [];

  for (let offset = 0; offset < horizonDays; offset++) {
    const dayDate = addDays(now, offset);
    const dayKey = keyOf(dayDate);
    const baseMidnight = parseKey(dayKey);
    const year = baseMidnight.getFullYear();
    const month = baseMidnight.getMonth();
    const dayOfMonth = baseMidnight.getDate();

    for (let habitIndex = 0; habitIndex < store.habits.length; habitIndex++) {
      const habit = store.habits[habitIndex];
      if (offset === 0 && isHabitDone(store, habit, today)) {
        continue;
      }

      const channelId = alarmChannelFor(habit);
      const isAlarm = channelId !== null;
      const times = slotTimesFor(habit, dayKey);
      for (let slotIndex = 0; slotIndex < times.length; slotIndex++) {
        const time = times[slotIndex];
        const [hh, mm] = time.split(':').map(Number);
        const fireAt = new Date(year, month, dayOfMonth, hh, mm, 0, 0);
        if (fireAt.getTime() < minFireMs) {
          continue;
        }
        collected.push({
          habitIndex,
          item: {
            id: `${habit.id}-${dayKey}-${time}`,
            kind: isAlarm ? 'alarm' : 'habit',
            habitId: habit.id,
            title: habit.name,
            body: messageFor(habit, dayKey, slotIndex),
            fireAt,
            alarm: isAlarm,
            channelId,
          },
        });
      }
    }
  }

  collected.sort((a, b) => {
    const diff = a.item.fireAt.getTime() - b.item.fireAt.getTime();
    if (diff !== 0) return diff;
    return a.habitIndex - b.habitIndex;
  });

  return collected.slice(0, cap).map((entry) => entry.item);
}
