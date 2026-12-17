import {
  CATEGORIES,
  type DateKey,
  type DayHabitValue,
  type DayItemsEntry,
  type DayNotesEntry,
  type Habit,
  type HabitCategory,
  type HabitType,
  type IntervalUnit,
  type Log,
  type Store,
} from '../types';
import { isDateKey, parseKey, weekdayOf } from './dates';

export const MAX_HABITS = 100;
export const MAX_LOG_DAYS = 2000;
export const MAX_IMPORT_BYTES = 512 * 1024;
export const MAX_NOTE_LENGTH = 120;
export const SKIP_LOG_KEY = '__skip';
export const NOTE_LOG_KEY = '__note';
export const POISON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const CAT_ICON: Record<string, string> = {
  Water: 'drop',
  Gym: 'gym',
  Study: 'book',
  Code: 'code',
  Custom: 'plus',
};

/** Return the icon name for a habit category. */
export function catIcon(category: HabitCategory): string {
  return CAT_ICON[category] || 'info';
}

/** Map a habit category to its behaviour type. */
export function catType(category: HabitCategory): HabitType {
  if (category === 'Gym') return 'gym';
  if (category === 'Study') return 'items';
  return 'normal';
}

/** Check that an object key is a safe string and not a prototype-pollution key. */
export function isSafeKey(key: unknown): key is string {
  return typeof key === 'string' && !POISON_KEYS.has(key);
}

/** Check that a string is a valid 24-hour "HH:MM" time. */
export function isValidTime(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** Return a fresh empty store. */
export function emptyStore(): Store {
  return { habits: [], log: {}, customExercises: {} };
}

/**
 * Build a short habit ID matching /^[a-zA-Z0-9_-]{1,40}$/.
 * Takes a timestamp in milliseconds (and optional suffix) so it stays pure.
 */
export function makeId(timestampMs: number, suffix?: string): string {
  const rand = suffix ?? Math.random().toString(36).slice(2, 7);
  const raw = `h${Math.abs(Math.floor(timestampMs)).toString(36)}${rand}`;
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '');
  return (clean || 'h1').slice(0, 40);
}

function isRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

/** Clean and fill in defaults for a raw habit object, or return null if invalid. */
export function fixHabit(
  raw: unknown,
  fallbackCreatedAt: DateKey,
  generateId?: () => string
): Habit | null {
  if (!isRecord(raw)) return null;

  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 100) : '';
  if (!name) return null;

  const days = Array.isArray(raw.days)
    ? raw.days.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
    : [];

  let category: HabitCategory | null =
    typeof raw.category === 'string' && (CATEGORIES as readonly string[]).includes(raw.category)
      ? (raw.category as HabitCategory)
      : null;

  if (!category) {
    if (raw.type === 'gym') category = 'Gym';
    else if (raw.type === 'items') category = 'Study';
    else {
      const match = CATEGORIES.find((c) => c.toLowerCase() === name.toLowerCase());
      if (match) {
        category = match;
      } else if (
        typeof raw.icon === 'string' &&
        ['drop', 'gym', 'book', 'code'].includes(raw.icon)
      ) {
        const byIcon: Record<string, HabitCategory> = {
          drop: 'Water',
          gym: 'Gym',
          book: 'Study',
          code: 'Code',
        };
        category = byIcon[raw.icon] || 'Custom';
      } else {
        category = 'Custom';
      }
    }
  }

  const unit: IntervalUnit =
    raw.intervalUnit === 'hours' || raw.intervalUnit === 'minutes'
      ? raw.intervalUnit
      : category === 'Break from screen'
        ? 'minutes'
        : 'hours';

  const minVal = unit === 'minutes' ? 15 : 1;
  const rawNum = Number(raw.intervalNum);
  const intervalNum =
    raw.intervalNum !== null &&
    raw.intervalNum !== '' &&
    raw.intervalNum !== undefined &&
    Number.isFinite(rawNum) &&
    rawNum >= minVal &&
    rawNum <= 1440
      ? Math.round(rawNum)
      : category === 'Break from screen'
        ? 30
        : 1;

  const id =
    typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{1,40}$/.test(raw.id)
      ? raw.id
      : generateId
        ? generateId()
        : makeId(parseKey(fallbackCreatedAt).getTime(), '0');

  const isInterval = category === 'Water' || category === 'Break from screen';
  const type = catType(category);
  const rawTarget = Number(raw.targetCount);
  const targetCount =
    type === 'normal' && Number.isInteger(rawTarget) && rawTarget >= 2 && rawTarget <= 99
      ? rawTarget
      : undefined;
  const rawWeeklyGoal = Number(raw.weeklyGoal);
  const weeklyGoal =
    Number.isInteger(rawWeeklyGoal) && rawWeeklyGoal >= 1 && rawWeeklyGoal <= 7
      ? rawWeeklyGoal
      : undefined;

  return {
    id,
    name,
    icon: catIcon(category),
    category,
    type,
    days: [...new Set(days)].sort((a, b) => a - b),
    reminder: isValidTime(raw.reminder) ? raw.reminder : '07:15',
    intervalNum,
    intervalUnit: unit,
    windowFrom: isValidTime(raw.windowFrom) ? raw.windowFrom : '09:00',
    windowTo: isValidTime(raw.windowTo) ? raw.windowTo : '21:00',
    createdAt: isDateKey(raw.createdAt) ? raw.createdAt : fallbackCreatedAt,
    alarm: isInterval ? false : raw.alarm === true,
    ...(raw.archived === true ? { archived: true } : {}),
    ...(targetCount !== undefined ? { targetCount } : {}),
    ...(weeklyGoal !== undefined ? { weeklyGoal } : {}),
  };
}

/** Sanitize a raw log object, keeping only valid date keys (last 2000) and safe values. */
export function sanitizeLog(rawLog: unknown): Log {
  const log: Log = {};
  if (!isRecord(rawLog)) return log;

  const keys = Object.keys(rawLog)
    .filter((k) => isSafeKey(k) && isDateKey(k))
    .sort()
    .slice(-MAX_LOG_DAYS);

  for (const key of keys) {
    const day = rawLog[key];
    if (!isRecord(day)) continue;
    const cleanDay: Record<string, DayHabitValue> = {};

    for (const habitId of Object.keys(day)) {
      if (!isSafeKey(habitId)) continue;
      const val = day[habitId];
      if (habitId === NOTE_LOG_KEY && isRecord(val)) {
        const cleanNotes: DayNotesEntry = {};
        for (const id of Object.keys(val)) {
          if (!isSafeKey(id)) continue;
          const v = val[id];
          if (typeof v === 'string') {
            const trimmed = v.trim().slice(0, MAX_NOTE_LENGTH);
            if (trimmed.length > 0) cleanNotes[id] = trimmed;
          }
        }
        if (Object.keys(cleanNotes).length > 0) cleanDay[habitId] = cleanNotes;
      } else if (typeof val === 'boolean') {
        cleanDay[habitId] = val;
      } else if (typeof val === 'number' && Number.isFinite(val) && val >= 0 && val <= 999) {
        cleanDay[habitId] = Math.round(val);
      } else if (isRecord(val)) {
        const cleanEntry: DayItemsEntry = {};
        for (const name of Object.keys(val)) {
          if (!isSafeKey(name)) continue;
          const v = val[name];
          if (typeof v === 'boolean') cleanEntry[name] = v;
        }
        if (Object.keys(cleanEntry).length > 0) cleanDay[habitId] = cleanEntry;
      }
    }

    if (Object.keys(cleanDay).length > 0) log[key] = cleanDay;
  }

  return log;
}

/** Sanitize custom exercises: max 50 groups, max 100 unique trimmed names (<= 40 chars) per group. */
export function sanitizeCustomExercises(rawEx: unknown): Record<string, string[]> {
  const customExercises: Record<string, string[]> = {};
  if (!isRecord(rawEx)) return customExercises;

  for (const group of Object.keys(rawEx).slice(0, 50)) {
    if (!isSafeKey(group)) continue;
    const arr = rawEx[group];
    if (!Array.isArray(arr)) continue;

    const clean = [
      ...new Set(
        arr
          .filter((n): n is string => typeof n === 'string')
          .map((n) => n.trim())
          .filter((n) => n.length > 0 && n.length <= 40)
      ),
    ].slice(0, 100);

    if (clean.length > 0) customExercises[group] = clean;
  }

  return customExercises;
}

/** Sanitize an entire store object, enforcing all limits, types, and unique habit IDs. */
export function sanitizeStore(
  parsed: unknown,
  fallbackCreatedAt: DateKey,
  generateId?: () => string
): Store {
  if (!isRecord(parsed)) return emptyStore();

  let counter = 0;
  const nextId =
    generateId ?? (() => makeId(parseKey(fallbackCreatedAt).getTime(), String(++counter)));

  const rawHabits = Array.isArray(parsed.habits) ? parsed.habits.slice(0, MAX_HABITS) : [];
  const seenIds = new Set<string>();
  const habits: Habit[] = [];

  for (const rawHabit of rawHabits) {
    const fixed = fixHabit(rawHabit, fallbackCreatedAt, nextId);
    if (!fixed) continue;
    while (seenIds.has(fixed.id)) {
      fixed.id = nextId();
    }
    seenIds.add(fixed.id);
    habits.push(fixed);
  }

  return {
    habits,
    log: sanitizeLog(parsed.log),
    customExercises: sanitizeCustomExercises(parsed.customExercises),
  };
}

/** Return active (non-archived) habits scheduled on `key` (matching weekday and created on or before `key`). */
export function scheduledOn(store: Store, key: DateKey): Habit[] {
  const wd = weekdayOf(key);
  return store.habits.filter((h) => !h.archived && h.days.includes(wd) && key >= h.createdAt);
}

/** Return the exercise/topic map for one habit on one day, or null if none exists. */
export function dayEntry(store: Store, key: DateKey, habitId: string): DayItemsEntry | null {
  if (habitId === NOTE_LOG_KEY || habitId === SKIP_LOG_KEY) return null;
  const day = store.log[key];
  if (!day) return null;
  const entry = day[habitId];
  return entry && typeof entry === 'object' && !Array.isArray(entry)
    ? (entry as DayItemsEntry)
    : null;
}

/** Return the chosen exercise/topic names for one habit on one day. */
export function dayExercises(store: Store, key: DateKey, habitId: string): string[] {
  const entry = dayEntry(store, key, habitId);
  return entry ? Object.keys(entry) : [];
}

/**
 * Return a new store with the chosen names saved for one day.
 * Preserves true ticks from `prevEntry`; other names start false. Empty list removes the entry.
 */
export function writeDayExercises(
  store: Store,
  key: DateKey,
  habitId: string,
  names: string[],
  prevEntry: DayItemsEntry | null
): Store {
  if (!isSafeKey(key) || !isSafeKey(habitId)) return store;

  const prevDay = store.log[key] || {};
  const nextDay = { ...prevDay };

  if (names.length === 0) {
    delete nextDay[habitId];
  } else {
    const entry: DayItemsEntry = {};
    for (const n of names) {
      if (!isSafeKey(n)) continue;
      entry[n] = Boolean(prevEntry && prevEntry[n] === true);
    }
    if (Object.keys(entry).length > 0) {
      nextDay[habitId] = entry;
    } else {
      delete nextDay[habitId];
    }
  }

  const nextLog = { ...store.log };
  if (Object.keys(nextDay).length === 0) {
    delete nextLog[key];
  } else {
    nextLog[key] = nextDay;
  }

  return { ...store, log: nextLog };
}

/**
 * Return the exercise/topic names from the most recent day strictly before `beforeKey`
 * that has a non-empty list for `habitId`, or null if none exists.
 */
export function lastWorkoutNames(
  store: Store,
  habitId: string,
  beforeKey: DateKey
): string[] | null {
  const keys = Object.keys(store.log)
    .filter((k) => isDateKey(k) && k < beforeKey)
    .sort()
    .reverse();

  for (const k of keys) {
    const entry = dayEntry(store, k, habitId);
    if (entry && Object.keys(entry).length > 0) {
      return Object.keys(entry);
    }
  }
  return null;
}

/** Return the numeric completion count for a habit on `key` (0 if unset, 1 if boolean true). */
export function habitCount(store: Store, habit: Habit, key: DateKey): number {
  const val = (store.log[key] || {})[habit.id];
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.max(0, Math.round(val));
  }
  return val === true ? 1 : 0;
}

/**
 * Check whether one habit is done on `key`.
 * Gym/items habits require a non-empty list with every item ticked true.
 * Counter habits (`targetCount >= 2`) require `habitCount >= targetCount`.
 */
export function isHabitDone(store: Store, habit: Habit, key: DateKey): boolean {
  if (habit.type === 'gym' || habit.type === 'items') {
    const entry = dayEntry(store, key, habit.id);
    if (!entry) return false;
    const names = Object.keys(entry);
    return names.length > 0 && names.every((n) => entry[n] === true);
  }
  if (habit.targetCount && habit.targetCount > 1) {
    return habitCount(store, habit, key) >= habit.targetCount;
  }
  return (store.log[key] || {})[habit.id] === true;
}

/** Return true when `habitId` is explicitly skipped on `key`. */
export function isHabitSkipped(store: Store, habitId: string, key: DateKey): boolean {
  const skips = store.log[key]?.[SKIP_LOG_KEY];
  if (!isRecord(skips)) return false;
  return skips[habitId] === true;
}

/** Return true when `habit` is either done or skipped on `key`. */
export function isHabitHandled(store: Store, habit: Habit, key: DateKey): boolean {
  return isHabitDone(store, habit, key) || isHabitSkipped(store, habit.id, key);
}

/** Return how many habits were scheduled and how many are done or skipped on `key`. */
export function dayStatus(
  store: Store,
  key: DateKey
): { total: number; done: number; complete: boolean } {
  const list = scheduledOn(store, key);
  const done = list.filter((h) => isHabitDone(store, h, key)).length;
  const complete = list.length > 0 && list.every((h) => isHabitHandled(store, h, key));
  return { total: list.length, done, complete };
}

/** Return true when at least one habit is scheduled on `key` and all are done or skipped. */
export function allDoneToday(store: Store, key: DateKey): boolean {
  const list = scheduledOn(store, key);
  return list.length > 0 && list.every((h) => isHabitHandled(store, h, key));
}

/**
 * Return a new store with a tick (or untick) recorded for one habit on `key`.
 * Marking done clears any skip for that habit on `key`. Does not mutate input.
 */
export function setDone(
  store: Store,
  habit: Habit,
  key: DateKey,
  done: boolean,
  exercise?: string
): Store {
  if (!isSafeKey(key) || !isSafeKey(habit.id)) return store;

  const prevDay = store.log[key] || {};
  const nextDay = { ...prevDay };

  if (habit.type === 'gym' || habit.type === 'items') {
    if (typeof exercise !== 'string' || !exercise || !isSafeKey(exercise)) return store;
    const existing = dayEntry(store, key, habit.id);
    const nextEntry: DayItemsEntry = existing ? { ...existing } : {};
    nextEntry[exercise] = done === true;
    nextDay[habit.id] = nextEntry;
  } else {
    if (done) {
      nextDay[habit.id] = true;
    } else {
      delete nextDay[habit.id];
    }
  }

  if (done) {
    const prevSkips = nextDay[SKIP_LOG_KEY];
    if (isRecord(prevSkips) && prevSkips[habit.id] === true) {
      const nextSkips: DayItemsEntry = { ...(prevSkips as DayItemsEntry) };
      delete nextSkips[habit.id];
      if (Object.keys(nextSkips).length === 0) {
        delete nextDay[SKIP_LOG_KEY];
      } else {
        nextDay[SKIP_LOG_KEY] = nextSkips;
      }
    }
  }

  const nextLog = { ...store.log };
  if (Object.keys(nextDay).length === 0) {
    delete nextLog[key];
  } else {
    nextLog[key] = nextDay;
  }

  return { ...store, log: nextLog };
}

/**
 * Set a numeric count (0..999) for a counter habit on `key`.
 * Count 0 removes the entry; count >= 1 clears any skip for that habit on `key`.
 */
export function setHabitCount(
  store: Store,
  habit: Habit,
  key: DateKey,
  rawCount: number
): Store {
  if (!isSafeKey(key) || !isSafeKey(habit.id)) return store;
  const count = Math.max(0, Math.min(999, Math.round(rawCount)));
  const prevDay = store.log[key] || {};
  const nextDay = { ...prevDay };

  if (count <= 0) {
    delete nextDay[habit.id];
  } else {
    nextDay[habit.id] = count;
    const prevSkips = nextDay[SKIP_LOG_KEY];
    if (isRecord(prevSkips) && prevSkips[habit.id] === true) {
      const nextSkips: DayItemsEntry = { ...(prevSkips as DayItemsEntry) };
      delete nextSkips[habit.id];
      if (Object.keys(nextSkips).length === 0) {
        delete nextDay[SKIP_LOG_KEY];
      } else {
        nextDay[SKIP_LOG_KEY] = nextSkips;
      }
    }
  }

  const nextLog = { ...store.log };
  if (Object.keys(nextDay).length === 0) {
    delete nextLog[key];
  } else {
    nextLog[key] = nextDay;
  }

  return { ...store, log: nextLog };
}

/** Mark or unmark a habit as skipped on `key`. Skipping clears done state on `key`. */
export function setSkipped(
  store: Store,
  habit: Habit,
  key: DateKey,
  skipped: boolean
): Store {
  if (!isSafeKey(key) || !isSafeKey(habit.id)) return store;

  const prevDay = store.log[key] || {};
  const nextDay = { ...prevDay };
  const prevSkips = nextDay[SKIP_LOG_KEY];
  const nextSkips: DayItemsEntry = isRecord(prevSkips)
    ? { ...(prevSkips as DayItemsEntry) }
    : {};

  if (skipped) {
    nextSkips[habit.id] = true;
    delete nextDay[habit.id];
  } else {
    delete nextSkips[habit.id];
  }

  if (Object.keys(nextSkips).length === 0) {
    delete nextDay[SKIP_LOG_KEY];
  } else {
    nextDay[SKIP_LOG_KEY] = nextSkips;
  }

  const nextLog = { ...store.log };
  if (Object.keys(nextDay).length === 0) {
    delete nextLog[key];
  } else {
    nextLog[key] = nextDay;
  }

  return { ...store, log: nextLog };
}

/** Read the optional 1-line note for `habitId` on `key`. */
export function habitNote(store: Store, habitId: string, key: DateKey): string {
  const notes = store.log[key]?.[NOTE_LOG_KEY];
  if (!isRecord(notes)) return '';
  const val = notes[habitId];
  return typeof val === 'string' ? val : '';
}

/** Set or clear the optional 1-line note for `habitId` on `key`. */
export function setHabitNote(
  store: Store,
  habitId: string,
  key: DateKey,
  rawNote: string
): Store {
  if (!isSafeKey(key) || !isSafeKey(habitId)) return store;

  const trimmed = rawNote.trim().slice(0, MAX_NOTE_LENGTH);
  const prevDay = store.log[key] || {};
  const nextDay = { ...prevDay };
  const prevNotes = nextDay[NOTE_LOG_KEY];
  const nextNotes: DayNotesEntry = isRecord(prevNotes)
    ? { ...(prevNotes as DayNotesEntry) }
    : {};

  if (trimmed.length > 0) {
    nextNotes[habitId] = trimmed;
  } else {
    delete nextNotes[habitId];
  }

  if (Object.keys(nextNotes).length === 0) {
    delete nextDay[NOTE_LOG_KEY];
  } else {
    nextDay[NOTE_LOG_KEY] = nextNotes;
  }

  const nextLog = { ...store.log };
  if (Object.keys(nextDay).length === 0) {
    delete nextLog[key];
  } else {
    nextLog[key] = nextDay;
  }

  return { ...store, log: nextLog };
}

/**
 * Swap `habitId` with the previous or next scheduled habit on `key` in `store.habits`.
 * Returns the original store if already at the boundary or not found.
 */
export function moveHabitOrder(
  store: Store,
  habitId: string,
  direction: 'up' | 'down',
  key: DateKey
): Store {
  const scheduled = scheduledOn(store, key);
  const schedIdx = scheduled.findIndex((h) => h.id === habitId);
  if (schedIdx === -1) return store;

  const targetSchedIdx = direction === 'up' ? schedIdx - 1 : schedIdx + 1;
  if (targetSchedIdx < 0 || targetSchedIdx >= scheduled.length) return store;

  const neighborId = scheduled[targetSchedIdx].id;
  const idxA = store.habits.findIndex((h) => h.id === habitId);
  const idxB = store.habits.findIndex((h) => h.id === neighborId);
  if (idxA === -1 || idxB === -1) return store;

  const nextHabits = [...store.habits];
  const temp = nextHabits[idxA];
  nextHabits[idxA] = nextHabits[idxB];
  nextHabits[idxB] = temp;
  return { ...store, habits: nextHabits };
}

/** Count how many days in the log had at least one scheduled habit and were fully completed. */
export function countCompleteDays(store: Store): number {
  let n = 0;
  for (const key of Object.keys(store.log)) {
    if (!isDateKey(key)) continue;
    const st = dayStatus(store, key);
    if (st.total > 0 && st.complete) n++;
  }
  return n;
}
