import type { DateKey, Store } from '../types';
import { isHabitDone, isHabitSkipped, scheduledOn, setDone } from './store';
import { computeStreak } from './streaks';

export const WIDGET_MAX_ITEMS = 5;

export interface WidgetHabitItem {
  id: string;
  name: string;
  done: boolean;
  skipped: boolean;
  isItemsHabit: boolean;
}

export interface WidgetSnapshot {
  dateKey: DateKey;
  total: number;
  done: number;
  streak: number;
  items: WidgetHabitItem[];
}

export interface PendingWidgetToggle {
  habitId: string;
  dateKey: DateKey;
  done: boolean;
}

/** Build a compact JSON-serializable snapshot of today's habits for the Android home widget. */
export function buildWidgetSnapshot(store: Store, today: DateKey): WidgetSnapshot {
  const scheduled = scheduledOn(store, today);
  const doneCount = scheduled.filter((h) => isHabitDone(store, h, today)).length;
  const streak = computeStreak(store, today);

  const items: WidgetHabitItem[] = scheduled.slice(0, WIDGET_MAX_ITEMS).map((h) => ({
    id: h.id,
    name: h.name,
    done: isHabitDone(store, h, today),
    skipped: isHabitSkipped(store, h.id, today),
    isItemsHabit: h.type === 'gym' || h.type === 'items',
  }));

  return {
    dateKey: today,
    total: scheduled.length,
    done: doneCount,
    streak,
    items,
  };
}

/**
 * Apply any habit ticks made on the Android home screen widget while the app was closed.
 * Ignores stale-date toggles, unknown habit IDs, and checklist-based Gym/Study habits.
 */
export function applyPendingWidgetToggles(
  store: Store,
  toggles: readonly PendingWidgetToggle[],
  today: DateKey
): Store {
  let next = store;
  for (const toggle of toggles) {
    if (toggle.dateKey !== today) continue;
    const habit = next.habits.find((h) => h.id === toggle.habitId);
    if (!habit || habit.type === 'gym' || habit.type === 'items') continue;
    next = setDone(next, habit, today, toggle.done);
  }
  return next;
}
