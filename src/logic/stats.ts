import type { DateKey, Store } from '../types';
import { addDays, keyOf, parseKey, weekdayOf } from './dates';
import { dayStatus, isHabitDone, isHabitSkipped } from './store';
import { computeBestStreak, walkHabitStreak } from './streaks';

export interface Last7DayStat {
  key: DateKey;
  dayLabel: string;
  pct: number;
  barHeightPct: number;
}

export interface HabitRowStat {
  id: string;
  name: string;
  streak: number;
  rate30: number;
}

export interface StatsData {
  hasHabits: boolean;
  bestStreak: number;
  todayPct: number;
  last7: Last7DayStat[];
  habitRows: HabitRowStat[];
}

/** Return a new store with completion history cleared, leaving habits and customExercises intact. */
export function resetLog(store: Store): Store {
  return {
    ...store,
    log: {},
  };
}

/** Build all stats for the Stats screen from the existing store and streak logic. */
export function buildStats(store: Store, today: DateKey): StatsData {
  const hasHabits = store.habits.length > 0;
  if (!hasHabits) {
    return {
      hasHabits: false,
      bestStreak: 0,
      todayPct: 0,
      last7: [],
      habitRows: [],
    };
  }

  const todaySt = dayStatus(store, today);
  const todayPct = todaySt.total ? Math.round((todaySt.done / todaySt.total) * 100) : 0;
  const bestStreak = computeBestStreak(store, today);

  const todayDate = parseKey(today);
  const last7: Last7DayStat[] = [];
  for (let i = 6; i >= 0; i--) {
    const key = keyOf(addDays(todayDate, -i));
    const st = dayStatus(store, key);
    const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
    last7.push({
      key,
      dayLabel: key.slice(8),
      pct,
      barHeightPct: Math.max(4, pct),
    });
  }

  const habitRows: HabitRowStat[] = store.habits
    .filter((h) => !h.archived)
    .map((h) => {
    const streak = walkHabitStreak(store, h, today).current;
    let done = 0;
    let total = 0;
    for (let i = 29; i >= 0; i--) {
      const key = keyOf(addDays(todayDate, -i));
      if (!h.days.includes(weekdayOf(key)) || key < h.createdAt) continue;
      if (isHabitSkipped(store, h.id, key)) continue;
      total++;
      if (isHabitDone(store, h, key)) done++;
    }
    const rate30 = total ? Math.round((done / total) * 100) : 0;
    return {
      id: h.id,
      name: h.name,
      streak,
      rate30,
    };
  });

  return {
    hasHabits: true,
    bestStreak,
    todayPct,
    last7,
    habitRows,
  };
}
