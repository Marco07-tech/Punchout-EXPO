import type { Habit, Store } from '../../types';
import {
  BILL_AUTO_OPEN_DELAY_MS,
  canOpenBill,
  PRINT_MS,
  PRINT_STEPS,
  shouldAutoOpenBill,
  steppedProgress,
} from '../bill';

const makeHabit = (overrides: Partial<Habit> = {}): Habit => ({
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
  ...overrides,
});

describe('bill pure logic', () => {
  test('constants match original timing', () => {
    expect(PRINT_MS).toBe(1920);
    expect(PRINT_STEPS).toBe(40);
    expect(BILL_AUTO_OPEN_DELAY_MS).toBe(600);
  });

  test('shouldAutoOpenBill is true only when transitioning from incomplete to complete', () => {
    expect(shouldAutoOpenBill(false, true)).toBe(true);
    expect(shouldAutoOpenBill(true, true)).toBe(false);
    expect(shouldAutoOpenBill(false, false)).toBe(false);
    expect(shouldAutoOpenBill(true, false)).toBe(false);
  });

  test('steppedProgress quantises 0..1 into discrete steps', () => {
    expect(steppedProgress(-0.2, 40)).toBe(0);
    expect(steppedProgress(0, 40)).toBe(0);
    expect(steppedProgress(0.024, 40)).toBe(0);
    expect(steppedProgress(0.025, 40)).toBe(0.025);
    expect(steppedProgress(0.51, 40)).toBe(0.5);
    expect(steppedProgress(0.99, 40)).toBe(0.975);
    expect(steppedProgress(1, 40)).toBe(1);
    expect(steppedProgress(1.5, 40)).toBe(1);
  });

  test('canOpenBill returns true only when all scheduled habits are done', () => {
    const h = makeHabit();
    const empty: Store = { habits: [], log: {}, customExercises: {} };
    expect(canOpenBill(empty, '2026-11-09')).toBe(false);

    const incomplete: Store = { habits: [h], log: {}, customExercises: {} };
    expect(canOpenBill(incomplete, '2026-11-09')).toBe(false);

    const complete: Store = {
      habits: [h],
      log: { '2026-11-09': { h1: true } },
      customExercises: {},
    };
    expect(canOpenBill(complete, '2026-11-09')).toBe(true);
  });
});
