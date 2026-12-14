import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Settings, Store } from '../../types';
import {
  clearPrevSnapshot,
  hasPrevSnapshot,
  loadPrevSnapshot,
  PREV_SNAPSHOT_KEY,
  savePrevSnapshot,
  undoLastRestore,
} from '../snapshot';
import { loadStore, saveStore } from '../storage';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

const sampleStore: Store = {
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

const defaultSettings: Settings = { sound: true, vibration: true };

describe('snapshot & undoLastRestore', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.restoreAllMocks();
  });

  test('snapshot round trip saves, detects, loads, and clears', async () => {
    expect(await hasPrevSnapshot()).toBe(false);
    expect(await savePrevSnapshot(sampleStore, defaultSettings, new Date(2026, 10, 9))).toBe(true);
    expect(await hasPrevSnapshot()).toBe(true);

    const raw = await loadPrevSnapshot();
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw!).app).toBe('punchout');

    await clearPrevSnapshot();
    expect(await hasPrevSnapshot()).toBe(false);
  });

  test('undoLastRestore restores habits, log, and customExercises and clears copy', async () => {
    await savePrevSnapshot(sampleStore, defaultSettings, new Date(2026, 10, 9));
    const cleared: Store = { habits: sampleStore.habits, log: {}, customExercises: {} };
    await saveStore(cleared);

    const res = await undoLastRestore(cleared, '2026-11-09');
    expect(res.status).toBe('ok');
    if (res.status !== 'ok') return;

    expect(res.store).toEqual(sampleStore);
    expect(await loadStore(new Date(2026, 10, 9))).toEqual(sampleStore);
    expect(await hasPrevSnapshot()).toBe(false);
  });

  test('undoLastRestore with no copy returns empty', async () => {
    const res = await undoLastRestore(sampleStore, '2026-11-09');
    expect(res).toEqual({ status: 'empty' });
  });

  test('undoLastRestore with corrupted copy leaves data unchanged and keeps copy', async () => {
    await saveStore(sampleStore);
    await AsyncStorage.setItem(PREV_SNAPSHOT_KEY, '{corrupted json');

    const res = await undoLastRestore(sampleStore, '2026-11-09');
    expect(res).toEqual({ status: 'error' });
    expect(await hasPrevSnapshot()).toBe(true);
    expect(await loadStore(new Date(2026, 10, 9))).toEqual(sampleStore);
  });
});
