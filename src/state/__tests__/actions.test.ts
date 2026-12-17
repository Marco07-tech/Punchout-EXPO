import AsyncStorage from '@react-native-async-storage/async-storage';

import { buildExportJSON } from '../../logic/backup';
import { dayExercises, isHabitDone, scheduledOn } from '../../logic/store';
import { hasPrevSnapshot } from '../../storage/snapshot';
import * as storage from '../../storage/storage';
import type { Habit, Settings, Store } from '../../types';
import {
  addCustomExerciseAction,
  confirmRestoreAction,
  repeatLastWorkoutAction,
  resetStatsAction,
  setDayExercisesAction,
  setHabitArchivedAction,
  toggleHabitAction,
  undoResetAction,
  undoRestoreAction,
  updateSettingsAction,
} from '../actions';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

const TODAY = '2026-11-09';

const normalHabit: Habit = {
  id: 'w1',
  name: 'Water',
  icon: 'drop',
  category: 'Water',
  type: 'normal',
  days: [0, 1, 2, 3, 4, 5, 6],
  reminder: '07:15',
  intervalNum: 1,
  intervalUnit: 'hours',
  windowFrom: '09:00',
  windowTo: '21:00',
  createdAt: TODAY,
  alarm: false,
};

const gymHabit: Habit = {
  id: 'g1',
  name: 'Gym',
  icon: 'gym',
  category: 'Gym',
  type: 'gym',
  days: [0, 1, 2, 3, 4, 5, 6],
  reminder: '07:15',
  intervalNum: 1,
  intervalUnit: 'hours',
  windowFrom: '09:00',
  windowTo: '21:00',
  createdAt: TODAY,
  alarm: false,
};

describe('toggleHabitAction', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.restoreAllMocks();
  });

  test('ticks and unticks a normal habit', async () => {
    const initial: Store = { habits: [normalHabit], log: {}, customExercises: {} };

    const res1 = await toggleHabitAction(initial, TODAY, 'w1');
    expect(res1.ok).toBe(true);
    expect(isHabitDone(res1.store, normalHabit, TODAY)).toBe(true);

    const res2 = await toggleHabitAction(res1.store, TODAY, 'w1');
    expect(res2.ok).toBe(true);
    expect(isHabitDone(res2.store, normalHabit, TODAY)).toBe(false);
  });

  test('ticks an exercise on a gym habit', async () => {
    const initial: Store = {
      habits: [gymHabit],
      log: { [TODAY]: { g1: { 'Bench Press': false, Squat: true } } },
      customExercises: {},
    };

    const res = await toggleHabitAction(initial, TODAY, 'g1', 'Bench Press');
    expect(res.ok).toBe(true);
    expect(isHabitDone(res.store, gymHabit, TODAY)).toBe(true);
    expect(initial.log[TODAY].g1).toEqual({ 'Bench Press': false, Squat: true });
  });

  test('rolls back to original store when save fails', async () => {
    const initial: Store = { habits: [normalHabit], log: {}, customExercises: {} };
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('Quota exceeded'));

    const res = await toggleHabitAction(initial, TODAY, 'w1');
    expect(res.ok).toBe(false);
    expect(res.store).toBe(initial);
    expect(isHabitDone(res.store, normalHabit, TODAY)).toBe(false);
  });
});

describe('picker & repeat state actions', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.restoreAllMocks();
  });

  test('setDayExercisesAction keeps ticks for kept names and deletes entry when empty', async () => {
    const initial: Store = {
      habits: [gymHabit],
      log: { [TODAY]: { g1: { 'Bench Press': true, Squat: false } } },
      customExercises: {},
    };

    const res = await setDayExercisesAction(initial, 'g1', TODAY, ['Bench Press', 'Deadlift']);
    expect(res.ok).toBe(true);
    expect(res.store.log[TODAY].g1).toEqual({ 'Bench Press': true, Deadlift: false });

    const cleared = await setDayExercisesAction(res.store, 'g1', TODAY, []);
    expect(cleared.ok).toBe(true);
    expect(dayExercises(cleared.store, TODAY, 'g1')).toEqual([]);
    expect(cleared.store.log[TODAY]).toBeUndefined();
  });

  test('repeatLastWorkoutAction copies most recent earlier list unticked', async () => {
    const initial: Store = {
      habits: [gymHabit],
      log: {
        '2026-11-07': { g1: { 'Bench Press': true } },
        '2026-11-08': { g1: { Squat: true, Lunges: false } },
      },
      customExercises: {},
    };

    const res = await repeatLastWorkoutAction(initial, TODAY, 'g1');
    expect(res.ok).toBe(true);
    expect(res.store.log[TODAY].g1).toEqual({ Squat: false, Lunges: false });
  });

  test('addCustomExerciseAction adds item and leaves state unchanged on failed save', async () => {
    const initial: Store = { habits: [gymHabit], log: {}, customExercises: {} };
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('Disk full'));

    const failed = await addCustomExerciseAction(initial, 'Chest', 'Landmine Press');
    expect(failed.ok).toBe(false);
    expect(failed.store).toBe(initial);
    expect(failed.store.customExercises).toEqual({});

    const ok = await addCustomExerciseAction(initial, 'Chest', 'Landmine Press');
    expect(ok.ok).toBe(true);
    expect(ok.name).toBe('Landmine Press');
    expect(ok.store.customExercises.Chest).toEqual(['Landmine Press']);
  });
});

describe('resetStatsAction & undoResetAction', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.restoreAllMocks();
  });

  test('reset keeps habits and customExercises, and undo restores identical store', async () => {
    const initial: Store = {
      habits: [normalHabit],
      log: { [TODAY]: { w1: true } },
      customExercises: { Chest: ['Bench Press'] },
    };
    await storage.saveStore(initial);

    const resetRes = await resetStatsAction(initial, { sound: true, vibration: true });
    expect(resetRes.ok).toBe(true);
    expect(resetRes.store.log).toEqual({});
    expect(resetRes.store.habits).toEqual([normalHabit]);
    expect(resetRes.store.customExercises).toEqual({ Chest: ['Bench Press'] });
    expect(await hasPrevSnapshot()).toBe(true);

    const undoRes = await undoResetAction(resetRes.store, TODAY);
    expect(undoRes.ok).toBe(true);
    expect(undoRes.store).toEqual(initial);
    expect(await hasPrevSnapshot()).toBe(false);
  });

  test('failed reset save leaves state untouched and clears stale snapshot', async () => {
    const initial: Store = {
      habits: [normalHabit],
      log: { [TODAY]: { w1: true } },
      customExercises: {},
    };

    jest
      .spyOn(AsyncStorage, 'setItem')
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('Disk full'));

    const resetRes = await resetStatsAction(initial, { sound: true, vibration: true });
    expect(resetRes.ok).toBe(false);
    expect(resetRes.store).toBe(initial);
    expect(await hasPrevSnapshot()).toBe(false);
  });
});

describe('settings, restore & undo actions', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.restoreAllMocks();
  });

  test('settings toggles persist and reload', async () => {
    const start: Settings = { sound: true, vibration: true };

    const res1 = await updateSettingsAction(start, { sound: false });
    expect(res1.ok).toBe(true);
    expect(res1.settings).toEqual({ sound: false, vibration: true });

    const res2 = await updateSettingsAction(res1.settings, { vibration: false });
    expect(res2.ok).toBe(true);
    expect(res2.settings).toEqual({ sound: false, vibration: false });

    const reloaded = await storage.loadSettings();
    expect(reloaded).toEqual({ sound: false, vibration: false });
  });

  test('failed settings save reverts toggle and reports failure', async () => {
    const start: Settings = { sound: true, vibration: true };
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('Disk full'));

    const res = await updateSettingsAction(start, { sound: false });
    expect(res.ok).toBe(false);
    expect(res.settings).toEqual({ sound: true, vibration: true });
  });

  test('restore replaces data, creates undo copy, and undo brings old data back', async () => {
    const oldStore: Store = {
      habits: [normalHabit],
      log: { [TODAY]: { w1: true } },
      customExercises: { Arms: ['Curl'] },
    };
    await storage.saveStore(oldStore);

    const backupStore: Store = {
      habits: [gymHabit],
      log: { [TODAY]: { g1: { Squat: true } } },
      customExercises: { Legs: ['Squat'] },
    };
    const backup = buildExportJSON(
      backupStore,
      { sound: false, vibration: false },
      new Date(2026, 10, 9)
    );

    const restoreRes = await confirmRestoreAction(
      oldStore,
      { sound: true, vibration: true },
      backup,
      TODAY
    );
    expect(restoreRes.ok).toBe(true);
    expect(restoreRes.store).toEqual(backupStore);
    expect(await hasPrevSnapshot()).toBe(true);

    const undoRes = await undoRestoreAction(restoreRes.store, TODAY);
    expect(undoRes.ok).toBe(true);
    expect(undoRes.store).toEqual(oldStore);
    expect(await hasPrevSnapshot()).toBe(false);
  });

  test('failed restore leaves state unchanged and leaves no stale copy', async () => {
    const oldStore: Store = { habits: [normalHabit], log: {}, customExercises: {} };
    const backup = buildExportJSON(
      { habits: [gymHabit], log: {}, customExercises: {} },
      { sound: true, vibration: true },
      new Date(2026, 10, 9)
    );

    jest
      .spyOn(AsyncStorage, 'setItem')
      .mockResolvedValueOnce(undefined) // savePrevSnapshot succeeds
      .mockRejectedValueOnce(new Error('Quota exceeded')); // saveStore fails

    const res = await confirmRestoreAction(
      oldStore,
      { sound: true, vibration: true },
      backup,
      TODAY
    );
    expect(res.ok).toBe(false);
    expect(res.store).toBe(oldStore);
    expect(await hasPrevSnapshot()).toBe(false);
  });

  test('failed undo keeps the saved copy and leaves current store unchanged', async () => {
    const oldStore: Store = { habits: [normalHabit], log: {}, customExercises: {} };
    const newStore: Store = { habits: [gymHabit], log: {}, customExercises: {} };
    const backup = buildExportJSON(
      newStore,
      { sound: true, vibration: true },
      new Date(2026, 10, 9)
    );

    const restoreRes = await confirmRestoreAction(
      oldStore,
      { sound: true, vibration: true },
      backup,
      TODAY
    );
    expect(restoreRes.ok).toBe(true);
    expect(await hasPrevSnapshot()).toBe(true);

    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('Disk full'));
    const undoRes = await undoRestoreAction(restoreRes.store, TODAY);
    expect(undoRes.ok).toBe(false);
    expect(undoRes.store).toBe(restoreRes.store);
    expect(await hasPrevSnapshot()).toBe(true);
  });

  test('setHabitArchivedAction hides archived habit from scheduledOn while preserving log', async () => {
    const initial: Store = {
      habits: [normalHabit],
      log: { [TODAY]: { w1: true } },
      customExercises: {},
    };

    const archived = await setHabitArchivedAction(initial, 'w1', true);
    expect(archived.ok).toBe(true);
    expect(archived.store.habits[0].archived).toBe(true);
    expect(scheduledOn(archived.store, TODAY)).toHaveLength(0);
    expect(archived.store.log[TODAY]).toEqual({ w1: true });

    const restored = await setHabitArchivedAction(archived.store, 'w1', false);
    expect(restored.ok).toBe(true);
    expect(restored.store.habits[0].archived).toBeUndefined();
    expect(scheduledOn(restored.store, TODAY)).toHaveLength(1);
  });
});
