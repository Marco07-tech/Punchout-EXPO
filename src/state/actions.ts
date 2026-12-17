import { applyImport } from '../logic/backup';
import {
  applyHabitEdit,
  buildNewHabit,
  deleteHabitFromStore,
  type HabitFormValues,
} from '../logic/habitForm';
import { addCustomExercise as addCustomExerciseToStore } from '../logic/picker';
import { resetLog } from '../logic/stats';
import {
  dayEntry,
  habitCount,
  isHabitDone,
  isHabitSkipped,
  lastWorkoutNames,
  makeId,
  MAX_HABITS,
  moveHabitOrder,
  setDone,
  setHabitCount,
  setHabitNote,
  setSkipped,
  writeDayExercises,
} from '../logic/store';
import {
  clearPrevSnapshot,
  savePrevSnapshot,
  undoLastRestore,
} from '../storage/snapshot';
import { commitStore, saveSettings } from '../storage/storage';
import type { BackupFile, DateKey, Settings, Store } from '../types';

export interface StoreActionResult {
  store: Store;
  ok: boolean;
}

export interface AddCustomActionResult {
  store: Store;
  ok: boolean;
  name?: string;
  reason?: string;
}

/**
 * Toggle a habit (or a specific exercise/topic for gym/study habits) on `today`
 * and persist via `commitStore`. Returns `{ store, ok }`.
 */
export async function toggleHabitAction(
  current: Store,
  today: DateKey,
  habitId: string,
  exerciseName?: string
): Promise<StoreActionResult> {
  const habit = current.habits.find((h) => h.id === habitId);
  if (!habit) return { store: current, ok: true };

  if (habit.type === 'gym' || habit.type === 'items') {
    if (!exerciseName) return { store: current, ok: true };
    const entry = dayEntry(current, today, habit.id);
    const nextDone = !(entry && entry[exerciseName] === true);
    return commitStore(current, (s) => setDone(s, habit, today, nextDone, exerciseName));
  }

  if (habit.targetCount && habit.targetCount > 1) {
    const cur = habitCount(current, habit, today);
    const nextCount = cur >= habit.targetCount ? 0 : cur + 1;
    return commitStore(current, (s) => setHabitCount(s, habit, today, nextCount));
  }

  const nextDone = !isHabitDone(current, habit, today);
  return commitStore(current, (s) => setDone(s, habit, today, nextDone));
}

/** Step a counter habit's count by `delta` (+1 or -1) on `today`. */
export async function stepHabitCountAction(
  current: Store,
  today: DateKey,
  habitId: string,
  delta: number
): Promise<StoreActionResult> {
  const habit = current.habits.find((h) => h.id === habitId);
  if (!habit) return { store: current, ok: true };
  const cur = habitCount(current, habit, today);
  const nextCount = Math.max(0, Math.min(999, cur + delta));
  return commitStore(current, (s) => setHabitCount(s, habit, today, nextCount));
}

/**
 * Copy the most recent earlier exercise/topic list into `today`,
 * preserving any existing ticks for shared items.
 */
export async function repeatLastWorkoutAction(
  current: Store,
  today: DateKey,
  habitId: string
): Promise<StoreActionResult> {
  const names = lastWorkoutNames(current, habitId, today);
  if (!names) return { store: current, ok: true };
  return commitStore(current, (s) =>
    writeDayExercises(s, today, habitId, names, dayEntry(s, today, habitId))
  );
}

/** Create a new habit from form values and persist via `commitStore`. */
export async function addHabitAction(
  current: Store,
  today: DateKey,
  values: HabitFormValues,
  nowMs: number = Date.now()
): Promise<StoreActionResult> {
  if (current.habits.length >= MAX_HABITS) {
    return { store: current, ok: false };
  }
  const habit = buildNewHabit(values, today, () => makeId(nowMs));
  return commitStore(current, (s) => ({
    ...s,
    habits: [...s.habits, habit],
  }));
}

/** Update an existing habit in place and persist via `commitStore`. */
export async function updateHabitAction(
  current: Store,
  habitId: string,
  values: HabitFormValues
): Promise<StoreActionResult> {
  const existing = current.habits.find((h) => h.id === habitId);
  if (!existing) return { store: current, ok: false };
  const updated = applyHabitEdit(existing, values);
  return commitStore(current, (s) => ({
    ...s,
    habits: s.habits.map((h) => (h.id === habitId ? updated : h)),
  }));
}

/** Delete a habit from `habits` (leaving log history intact) and persist via `commitStore`. */
export async function deleteHabitAction(
  current: Store,
  habitId: string
): Promise<StoreActionResult> {
  return commitStore(current, (s) => deleteHabitFromStore(s, habitId));
}

/** Archive or unarchive a habit in `habits` and persist via `commitStore`. */
export async function setHabitArchivedAction(
  current: Store,
  habitId: string,
  archived: boolean
): Promise<StoreActionResult> {
  const existing = current.habits.find((h) => h.id === habitId);
  if (!existing) return { store: current, ok: false };
  return commitStore(current, (s) => ({
    ...s,
    habits: s.habits.map((h) => {
      if (h.id !== habitId) return h;
      if (archived) return { ...h, archived: true };
      const { archived: _removed, ...rest } = h;
      return rest;
    }),
  }));
}

/** Toggle skipped state for `habitId` on `today` and persist via `commitStore`. */
export async function toggleSkipAction(
  current: Store,
  today: DateKey,
  habitId: string
): Promise<StoreActionResult> {
  const habit = current.habits.find((h) => h.id === habitId);
  if (!habit) return { store: current, ok: true };
  const nextSkipped = !isHabitSkipped(current, habit.id, today);
  return commitStore(current, (s) => setSkipped(s, habit, today, nextSkipped));
}

/** Save or clear a 1-line note for `habitId` on `today` and persist via `commitStore`. */
export async function setHabitNoteAction(
  current: Store,
  today: DateKey,
  habitId: string,
  note: string
): Promise<StoreActionResult> {
  return commitStore(current, (s) => setHabitNote(s, habitId, today, note));
}

/** Move `habitId` up or down among habits scheduled on `today` and persist via `commitStore`. */
export async function moveHabitOrderAction(
  current: Store,
  today: DateKey,
  habitId: string,
  direction: 'up' | 'down'
): Promise<StoreActionResult> {
  return commitStore(current, (s) => moveHabitOrder(s, habitId, direction, today));
}

/**
 * Save the selected exercise/topic names for `habitId` on `dayKey`,
 * preserving existing ticks for names that stay selected.
 */
export async function setDayExercisesAction(
  current: Store,
  habitId: string,
  dayKey: DateKey,
  names: string[]
): Promise<StoreActionResult> {
  return commitStore(current, (s) =>
    writeDayExercises(s, dayKey, habitId, names, dayEntry(s, dayKey, habitId))
  );
}

/** Add a custom exercise/topic to `group` and persist via `commitStore`. */
export async function addCustomExerciseAction(
  current: Store,
  group: string,
  rawName: string
): Promise<AddCustomActionResult> {
  const res = addCustomExerciseToStore(current, group, rawName);
  if (!res.ok) {
    return { store: current, ok: false, reason: res.reason };
  }
  const saved = await commitStore(current, () => res.store);
  if (!saved.ok) {
    return {
      store: current,
      ok: false,
      reason: 'Storage is full. Changes could not be saved.',
    };
  }
  return { store: saved.store, ok: true, name: res.name };
}

/**
 * Save a snapshot, then clear all completion history via `commitStore`.
 * If the save fails, clears the snapshot so no stale copy remains.
 */
export async function resetStatsAction(
  current: Store,
  settings: Settings,
  now: Date = new Date()
): Promise<StoreActionResult> {
  if (Object.keys(current.log).length === 0) {
    return { store: current, ok: true };
  }
  await savePrevSnapshot(current, settings, now);
  const res = await commitStore(current, resetLog);
  if (!res.ok) {
    await clearPrevSnapshot();
    return { store: current, ok: false };
  }
  return { store: res.store, ok: true };
}

/** Undo the last reset/restore from the saved previous snapshot. */
export async function undoResetAction(
  current: Store,
  today: DateKey
): Promise<StoreActionResult> {
  const res = await undoLastRestore(current, today);
  if (res.status === 'ok') {
    return { store: res.store, ok: true };
  }
  if (res.status === 'empty') {
    return { store: current, ok: true };
  }
  return { store: current, ok: false };
}

/**
 * Update sound or vibration settings and persist via `saveSettings`.
 * If saving fails, returns the previous `current` settings and `ok: false`.
 */
export async function updateSettingsAction(
  current: Settings,
  patch: Partial<Settings>
): Promise<{ settings: Settings; ok: boolean }> {
  const next: Settings = { ...current, ...patch };
  const ok = await saveSettings(next);
  if (!ok) {
    return { settings: current, ok: false };
  }
  return { settings: next, ok: true };
}

/**
 * Save a snapshot of current store & settings, then replace store data with
 * sanitized backup data. If saving fails, clears the snapshot and leaves state unchanged.
 */
export async function confirmRestoreAction(
  current: Store,
  settings: Settings,
  parsed: BackupFile,
  today: DateKey,
  now: Date = new Date()
): Promise<StoreActionResult> {
  await savePrevSnapshot(current, settings, now);
  const nextStore = applyImport(parsed, today);
  const res = await commitStore(current, () => nextStore);
  if (!res.ok) {
    await clearPrevSnapshot();
    return { store: current, ok: false };
  }
  return { store: res.store, ok: true };
}

/**
 * Undo the last restore using `undoLastRestore`.
 * If undo fails or no snapshot exists, keeps the saved snapshot (if any) and returns `ok: false`.
 */
export async function undoRestoreAction(
  current: Store,
  today: DateKey
): Promise<StoreActionResult> {
  const res = await undoLastRestore(current, today);
  if (res.status === 'ok') {
    return { store: res.store, ok: true };
  }
  return { store: current, ok: false };
}
