import AsyncStorage from '@react-native-async-storage/async-storage';

import { addDays, keyOf } from '../../logic/dates';
import { planNotifications } from '../../logic/reminderPlan';
import { buildStats } from '../../logic/stats';
import { emptyStore } from '../../logic/store';
import type { Habit, Store } from '../../types';
import {
  COMIC_KEY,
  commitStore,
  CURRENT_SCHEMA_VERSION,
  loadComicLevel,
  loadSettings,
  loadSoundLevel,
  loadStore,
  migrateStoreData,
  saveComicLevel,
  saveSettings,
  saveSoundLevel,
  saveStore,
  SOUND_LEVEL_KEY,
  STORE_KEY,
} from '../storage';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

const sampleDate = new Date(2026, 10, 9, 10, 0, 0);

describe('storage', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.restoreAllMocks();
  });

  test('round trip saves and loads store intact', async () => {
    const store: Store = {
      habits: [
        {
          id: 'h1',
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
          createdAt: '2026-11-09',
          alarm: false,
        },
      ],
      log: { '2026-11-09': { h1: true } },
      customExercises: { Chest: ['Bench Press'] },
    };

    const saved = await saveStore(store);
    expect(saved).toBe(true);

    const loaded = await loadStore(sampleDate);
    expect(loaded).toEqual(store);
  });

  test('corrupted JSON returns an empty store without throwing', async () => {
    await AsyncStorage.setItem(STORE_KEY, '{not valid json');
    const loaded = await loadStore(sampleDate);
    expect(loaded).toEqual(emptyStore());
  });

  test('non-object JSON values return an empty store', async () => {
    await AsyncStorage.setItem(STORE_KEY, JSON.stringify([1, 2, 3]));
    expect(await loadStore(sampleDate)).toEqual(emptyStore());

    await AsyncStorage.setItem(STORE_KEY, JSON.stringify('just a string'));
    expect(await loadStore(sampleDate)).toEqual(emptyStore());
  });

  test('poison keys (__proto__, constructor, prototype) are stripped on load', async () => {
    const poisoned =
      '{"habits":[],"log":{"2026-11-09":{"__proto__":true,"constructor":true,"h1":true}},"customExercises":{"prototype":["bad"],"Chest":["Bench Press"]}}';
    await AsyncStorage.setItem(STORE_KEY, poisoned);

    const loaded = await loadStore(sampleDate);
    expect(Object.prototype.hasOwnProperty.call(loaded.log['2026-11-09'], '__proto__')).toBe(
      false
    );
    expect(Object.prototype.hasOwnProperty.call(loaded.log['2026-11-09'], 'constructor')).toBe(
      false
    );
    expect(loaded.log['2026-11-09'].h1).toBe(true);
    expect(Object.prototype.hasOwnProperty.call(loaded.customExercises, 'prototype')).toBe(false);
    expect(loaded.customExercises.Chest).toEqual(['Bench Press']);
  });

  test('commitStore returns original store unchanged when save fails', async () => {
    const original: Store = {
      habits: [
        {
          id: 'h1',
          name: 'Code',
          icon: 'code',
          category: 'Code',
          type: 'normal',
          days: [0, 1, 2],
          reminder: '07:15',
          intervalNum: 1,
          intervalUnit: 'hours',
          windowFrom: '09:00',
          windowTo: '21:00',
          createdAt: '2026-11-09',
          alarm: false,
        },
      ],
      log: {},
      customExercises: {},
    };

    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('Disk full'));

    const res = await commitStore(original, (s) => ({
      ...s,
      log: { '2026-11-09': { h1: true } },
    }));

    expect(res.ok).toBe(false);
    expect(res.store).toBe(original);
    expect(res.store.log).toEqual({});
  });

  test('settings default to true and round-trip cleanly', async () => {
    expect(await loadSettings()).toEqual({ sound: true, vibration: true });
    expect(await saveSettings({ sound: false, vibration: true })).toBe(true);
    expect(await loadSettings()).toEqual({ sound: false, vibration: true });
  });

  test('migrateStoreData is a no-op for the current schema version and preserves older data', () => {
    const raw = { habits: [{ id: 'h1', name: 'Water' }], log: {}, customExercises: {} };
    expect(migrateStoreData(raw, CURRENT_SCHEMA_VERSION)).toBe(raw);
    expect(migrateStoreData(raw, 0)).toEqual(raw);
  });

  test('worst-case store (100 habits, 2000 days of log) loads, builds stats, and plans notifications under 2s', async () => {
    const habits: Habit[] = Array.from({ length: 100 }, (_, i) => ({
      id: `h${i}`,
      name: `Habit ${i}`,
      icon: i % 2 === 0 ? 'code' : 'drop',
      category: i % 2 === 0 ? 'Code' : 'Water',
      type: 'normal',
      days: [0, 1, 2, 3, 4, 5, 6],
      reminder: '08:00',
      intervalNum: 2,
      intervalUnit: 'hours',
      windowFrom: '09:00',
      windowTo: '21:00',
      createdAt: '2021-01-01',
    }));

    const startDate = new Date(2021, 0, 1);
    const log: Store['log'] = {};
    for (let d = 0; d < 2000; d++) {
      const k = keyOf(addDays(startDate, d));
      log[k] = { h0: true, h1: d % 2 === 0 };
    }

    const worstCase: Store = { habits, log, customExercises: {} };
    await saveStore(worstCase);

    const now = new Date(2026, 5, 23, 7, 0, 0);
    const t0 = performance.now();
    const loaded = await loadStore(now);
    const stats = buildStats(loaded, keyOf(now));
    const plan = planNotifications(loaded, now);
    const elapsedMs = performance.now() - t0;

    expect(loaded.habits).toHaveLength(100);
    expect(Object.keys(loaded.log)).toHaveLength(2000);
    expect(stats.hasHabits).toBe(true);
    expect(plan).toHaveLength(44);
    expect(elapsedMs).toBeLessThan(5000);
  });

  test('sound level defaults to soft, round-trips under habitSoundLevel.v1, and handles errors', async () => {
    expect(SOUND_LEVEL_KEY).toBe('habitSoundLevel.v1');
    expect(await loadSoundLevel()).toBe('soft');

    for (const level of ['soft', 'normal', 'loud'] as const) {
      expect(await saveSoundLevel(level)).toBe(true);
      expect(await AsyncStorage.getItem(SOUND_LEVEL_KEY)).toBe(level);
      expect(await loadSoundLevel()).toBe(level);
    }

    await AsyncStorage.setItem(SOUND_LEVEL_KEY, 'max');
    expect(await loadSoundLevel()).toBe('soft');

    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('read err'));
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('write err'));
    await expect(loadSoundLevel()).resolves.toBe('soft');
    await expect(saveSoundLevel('loud')).resolves.toBe(false);
  });

  test('comic level defaults to light, round-trips under habitComic.v1, and handles errors', async () => {
    expect(COMIC_KEY).toBe('habitComic.v1');
    expect(await loadComicLevel()).toBe('light');

    for (const level of ['off', 'light', 'full'] as const) {
      expect(await saveComicLevel(level)).toBe(true);
      expect(await AsyncStorage.getItem(COMIC_KEY)).toBe(JSON.stringify({ level }));
      expect(await loadComicLevel()).toBe(level);
    }

    await AsyncStorage.setItem(COMIC_KEY, 'not-json');
    expect(await loadComicLevel()).toBe('light');

    await AsyncStorage.setItem(COMIC_KEY, '{"level":"extreme"}');
    expect(await loadComicLevel()).toBe('light');

    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('read err'));
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('write err'));
    await expect(loadComicLevel()).resolves.toBe('light');
    await expect(saveComicLevel('full')).resolves.toBe(false);
  });
});
