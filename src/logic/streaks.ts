import type { DateKey, Habit, Store } from '../types';
import { addDays, isDateKey, keyOf, parseKey, weekdayOf, weekStart } from './dates';
import { isHabitDone, isHabitSkipped, scheduledOn } from './store';

export interface HabitStreakResult {
  current: number;
  best: number;
}

/**
 * Walk a single habit forwards from its createdAt date up to `today`.
 * Unscheduled days are skipped. Today never counts as a miss.
 * Normal habits reset on 1 miss; gym habits allow 2 misses per Mon-Sun week.
 */
export function walkHabitStreak(
  store: Store,
  habit: Habit,
  today: DateKey
): HabitStreakResult {
  let streak = 0;
  let best = 0;
  const misses: Record<DateKey, number> = {};

  let d = parseKey(habit.createdAt);
  const end = parseKey(today);
  if (d.getTime() > end.getTime()) {
    return { current: 0, best: 0 };
  }

  while (d.getTime() <= end.getTime()) {
    const key = keyOf(d);
    if (habit.days.includes(weekdayOf(key))) {
      if (isHabitDone(store, habit, key)) {
        streak++;
        if (streak > best) best = streak;
      } else if (isHabitSkipped(store, habit.id, key)) {
        // Skipped days preserve the streak without incrementing it.
      } else if (key !== today) {
        if (habit.type === 'gym') {
          const wk = weekStart(key);
          misses[wk] = (misses[wk] || 0) + 1;
          if (misses[wk] > 2) streak = 0;
        } else {
          streak = 0;
        }
      }
    }
    d = addDays(d, 1);
  }

  return { current: streak, best };
}

/** Current streak for one habit as of `today`. */
export function computeHabitStreak(store: Store, habit: Habit, today: DateKey): number {
  return walkHabitStreak(store, habit, today).current;
}

/** Best streak ever achieved for one habit up to `today`. */
export function computeHabitBestStreak(store: Store, habit: Habit, today: DateKey): number {
  return walkHabitStreak(store, habit, today).best;
}

/**
 * Count how many scheduled days of a gym habit were missed in the Mon-Sun week
 * of `key`, from Monday up to and including `key`.
 */
export function gymMissesUpTo(store: Store, habit: Habit, key: DateKey): number {
  let n = 0;
  let d = parseKey(weekStart(key));
  const end = parseKey(key);

  while (d.getTime() <= end.getTime()) {
    const k = keyOf(d);
    if (
      k >= habit.createdAt &&
      habit.days.includes(weekdayOf(k)) &&
      !isHabitDone(store, habit, k) &&
      !isHabitSkipped(store, habit.id, k)
    ) {
      n++;
    }
    d = addDays(d, 1);
  }

  return n;
}

/**
 * Return true if `key` had at least one scheduled habit and every scheduled habit
 * was either done or a gym habit within its 2-miss weekly allowance.
 */
export function isDayKept(store: Store, key: DateKey): boolean {
  const list = scheduledOn(store, key);
  if (list.length === 0) return false;

  return list.every((h) => {
    if (isHabitDone(store, h, key) || isHabitSkipped(store, h.id, key)) return true;
    if (h.type !== 'gym') return false;
    return gymMissesUpTo(store, h, key) <= 2;
  });
}

/**
 * Overall day streak walking backwards from `today` up to 800 days.
 * Today does not break the streak if not yet kept.
 */
export function computeStreak(store: Store, today: DateKey): number {
  let streak = 0;
  let d = parseKey(today);

  for (let i = 0; i < 800; i++) {
    const key = keyOf(d);
    if (scheduledOn(store, key).length > 0) {
      if (isDayKept(store, key)) {
        streak++;
      } else if (key !== today) {
        break;
      }
    }
    d = addDays(d, -1);
  }

  return streak;
}

/** Return the earliest valid date key present in the log or habit createdAt dates. */
export function earliestKnownDate(store: Store): DateKey | null {
  let min: DateKey | null = null;
  for (const k of Object.keys(store.log)) {
    if (isDateKey(k) && (!min || k < min)) min = k;
  }
  for (const h of store.habits) {
    if (isDateKey(h.createdAt) && (!min || h.createdAt < min)) min = h.createdAt;
  }
  return min;
}

/** Longest run of kept days up to and including `upToKey`. */
export function computeBestStreak(store: Store, upToKey: DateKey): number {
  const start = earliestKnownDate(store);
  if (!start || start > upToKey) return 0;

  let run = 0;
  let best = 0;
  let d = parseKey(start);
  const end = parseKey(upToKey);

  while (d.getTime() <= end.getTime()) {
    const key = keyOf(d);
    if (scheduledOn(store, key).length > 0) {
      if (isDayKept(store, key)) {
        run++;
        if (run > best) best = run;
      } else {
        run = 0;
      }
    }
    d = addDays(d, 1);
  }

  return best;
}

/**
 * Gym rest days used in the current Mon-Sun week before `today`, capped at 2.
 */
export function restDaysUsed(store: Store, today: DateKey): number {
  const start = parseKey(weekStart(today));
  const end = addDays(start, 6);
  let used = 0;

  for (const h of store.habits.filter((item) => item.type === 'gym')) {
    let n = 0;
    for (let d = new Date(start.getTime()); d <= end; d = addDays(d, 1)) {
      const key = keyOf(d);
      if (key >= today) break;
      if (
        h.days.includes(weekdayOf(key)) &&
        key >= h.createdAt &&
        !isHabitDone(store, h, key)
      ) {
        n++;
      }
    }
    if (n > used) used = n;
  }

  return Math.min(used, 2);
}
