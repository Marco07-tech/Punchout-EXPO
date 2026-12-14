import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  MOTION_KEY,
  loadMotionEnabled,
  saveMotionEnabled,
} from '../../storage/storage';
import {
  digitRollPlan,
  entrancePlayed,
  motionEnabled,
  shakeOffsets,
  staggerDelay,
} from '../motion';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

describe('motionEnabled', () => {
  test('returns true only when setting is on and reduceMotion is off', () => {
    expect(motionEnabled(true, false)).toBe(true);
    expect(motionEnabled(true, true)).toBe(false);
    expect(motionEnabled(false, false)).toBe(false);
    expect(motionEnabled(false, true)).toBe(false);
  });
});

describe('staggerDelay', () => {
  test('scales by step up to maxItems and caps beyond maxItems', () => {
    expect(staggerDelay(0, 40, 6)).toBe(0);
    expect(staggerDelay(3, 40, 6)).toBe(120);
    expect(staggerDelay(6, 40, 6)).toBe(240);
    expect(staggerDelay(10, 40, 6)).toBe(240);
    expect(staggerDelay(-2, 40, 6)).toBe(0);
  });
});

describe('digitRollPlan', () => {
  test('plans single-digit increase 5 to 6', () => {
    expect(digitRollPlan(5, 6)).toEqual([
      { positionFromRight: 0, changed: true, oldDigit: '5', newDigit: '6', enter: false },
    ]);
  });

  test('plans 0 to 1', () => {
    expect(digitRollPlan(0, 1)).toEqual([
      { positionFromRight: 0, changed: true, oldDigit: '0', newDigit: '1', enter: false },
    ]);
  });

  test('marks new leading digit as enter on length change (9 to 10, 99 to 100)', () => {
    expect(digitRollPlan(9, 10)).toEqual([
      { positionFromRight: 0, changed: true, oldDigit: '9', newDigit: '0', enter: false },
      { positionFromRight: 1, changed: true, oldDigit: '', newDigit: '1', enter: true },
    ]);

    expect(digitRollPlan(99, 100)).toEqual([
      { positionFromRight: 0, changed: true, oldDigit: '9', newDigit: '0', enter: false },
      { positionFromRight: 1, changed: true, oldDigit: '9', newDigit: '0', enter: false },
      { positionFromRight: 2, changed: true, oldDigit: '', newDigit: '1', enter: true },
    ]);
  });

  test('returns empty array for equal, decrease, or invalid values', () => {
    expect(digitRollPlan(5, 5)).toEqual([]);
    expect(digitRollPlan(6, 5)).toEqual([]);
    expect(digitRollPlan(-1, 2)).toEqual([]);
    expect(digitRollPlan(NaN, 2)).toEqual([]);
    expect(digitRollPlan(1.5, 2)).toEqual([]);
  });
});

describe('shakeOffsets', () => {
  test('alternates sign, decays smoothly, and ends at 0', () => {
    const offsets = shakeOffsets(6, 3);
    expect(offsets).toHaveLength(7);
    expect(offsets[offsets.length - 1]).toBe(0);

    for (let i = 0; i < offsets.length - 1; i++) {
      expect(offsets[i]).not.toBe(0);
      if (i > 0) {
        expect(Math.sign(offsets[i])).toBe(-Math.sign(offsets[i - 1]));
        expect(Math.abs(offsets[i])).toBeLessThan(Math.abs(offsets[i - 1]));
      }
    }
  });
});

describe('entrancePlayed tracker', () => {
  beforeEach(() => {
    entrancePlayed.clear();
  });

  test('tracks played keys once per launch', () => {
    expect(entrancePlayed.has('today')).toBe(false);
    entrancePlayed.mark('today');
    expect(entrancePlayed.has('today')).toBe(true);
    expect(entrancePlayed.has('stats')).toBe(false);
  });
});

describe('motion setting storage', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.restoreAllMocks();
  });

  test('defaults to true and persists under habitMotion.v1', async () => {
    expect(MOTION_KEY).toBe('habitMotion.v1');
    expect(await loadMotionEnabled()).toBe(true);
    expect(await saveMotionEnabled(false)).toBe(true);
    expect(await AsyncStorage.getItem(MOTION_KEY)).toBe(JSON.stringify({ enabled: false }));
    expect(await loadMotionEnabled()).toBe(false);
  });

  test('invalid JSON or failing storage falls back safely without throwing', async () => {
    await AsyncStorage.setItem(MOTION_KEY, 'not-json');
    expect(await loadMotionEnabled()).toBe(true);

    await AsyncStorage.setItem(MOTION_KEY, '[1,2]');
    expect(await loadMotionEnabled()).toBe(true);

    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('read fail'));
    await expect(loadMotionEnabled()).resolves.toBe(true);

    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('write fail'));
    await expect(saveMotionEnabled(false)).resolves.toBe(false);
  });
});
