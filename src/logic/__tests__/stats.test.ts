import type { Habit, Store } from '../../types';
import { addDays, keyOf, parseKey } from '../dates';
import { buildStats, resetLog } from '../stats';
import { computeBestStreak, computeHabitStreak } from '../streaks';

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

describe('stats pure logic', () => {
  test('no habits returns hasHabits false and empty lists', () => {
    const store: Store = { habits: [], log: {}, customExercises: {} };
    expect(buildStats(store, '2026-11-15')).toEqual({
      hasHabits: false,
      bestStreak: 0,
      todayPct: 0,
      last7: [],
      habitRows: [],
    });
  });

  test('habit created today counts only today in rate30', () => {
    const h = makeHabit({ id: 'h1', createdAt: '2026-11-15' });
    const store1: Store = { habits: [h], log: {}, customExercises: {} };
    const s1 = buildStats(store1, '2026-11-15');
    expect(s1.todayPct).toBe(0);
    expect(s1.habitRows[0].rate30).toBe(0);

    const store2: Store = { habits: [h], log: { '2026-11-15': { h1: true } }, customExercises: {} };
    const s2 = buildStats(store2, '2026-11-15');
    expect(s2.todayPct).toBe(100);
    expect(s2.habitRows[0].rate30).toBe(100);
    expect(s2.habitRows[0].streak).toBe(1);
  });

  test('days with nothing scheduled produce 0 pct and 4 barHeightPct', () => {
    // Scheduled only on Monday (0); today is Tuesday (1)
    const h = makeHabit({ days: [0], createdAt: '2026-11-09' });
    const store: Store = { habits: [h], log: {}, customExercises: {} };
    const s = buildStats(store, '2026-11-10');
    expect(s.todayPct).toBe(0);
    expect(s.last7[6].pct).toBe(0);
    expect(s.last7[6].barHeightPct).toBe(4);
  });

  test('30-day window boundary: day 29 counted, day 30 not', () => {
    const today = '2026-11-30';
    const day29 = keyOf(addDays(parseKey(today), -29)); // 2026-11-01 (included)
    const day30 = keyOf(addDays(parseKey(today), -30)); // 2026-10-31 (excluded)
    const h = makeHabit({ createdAt: day30 });

    const store: Store = {
      habits: [h],
      log: {
        [day30]: { h1: true }, // outside 30-day window -> must NOT count
        [day29]: { h1: true }, // inside 30-day window -> must count (1 of 30 = 3%)
      },
      customExercises: {},
    };

    const s = buildStats(store, today);
    expect(s.habitRows[0].rate30).toBe(Math.round((1 / 30) * 100));
  });

  test('habit created mid-window counts only days from createdAt', () => {
    // 10 days from 2026-11-06 to 2026-11-15 inclusive, 5 done -> 50%
    const h = makeHabit({ createdAt: '2026-11-06' });
    const store: Store = {
      habits: [h],
      log: {
        '2026-11-06': { h1: true },
        '2026-11-07': { h1: true },
        '2026-11-08': { h1: true },
        '2026-11-09': { h1: true },
        '2026-11-10': { h1: true },
      },
      customExercises: {},
    };
    const s = buildStats(store, '2026-11-15');
    expect(s.habitRows[0].rate30).toBe(50);
  });

  test('gym habit uses rest-day rule in bestStreak and habit streak', () => {
    const water = makeHabit({ id: 'w', name: 'Water', createdAt: '2026-11-09' });
    const gym = makeHabit({
      id: 'g',
      name: 'Gym',
      category: 'Gym',
      type: 'gym',
      days: [0, 1, 2],
      createdAt: '2026-11-09',
    });
    const store: Store = {
      habits: [water, gym],
      log: {
        '2026-11-09': { w: true },
        '2026-11-10': { w: true },
        '2026-11-11': { w: true, g: { Bench: true } },
        '2026-11-12': { w: true },
        '2026-11-13': { w: true },
        '2026-11-14': { w: true },
      },
      customExercises: {},
    };
    const s = buildStats(store, '2026-11-15');
    expect(s.bestStreak).toBe(computeBestStreak(store, '2026-11-15'));
    expect(s.bestStreak).toBe(6);
    expect(s.habitRows[0].streak).toBe(computeHabitStreak(store, water, '2026-11-15'));
    expect(s.habitRows[1].streak).toBe(computeHabitStreak(store, gym, '2026-11-15'));
    expect(s.habitRows[1].streak).toBe(1);
  });

  test('rounding at .5 rounds up with Math.round', () => {
    // 1 of 2 done = 50%, 1 of 8 = 12.5% -> 13%
    const h = makeHabit({ createdAt: '2026-11-08' }); // 8 days: Nov 8..15
    const store: Store = {
      habits: [h],
      log: { '2026-11-08': { h1: true } },
      customExercises: {},
    };
    const s = buildStats(store, '2026-11-15');
    expect(s.habitRows[0].rate30).toBe(13);
  });

  test('last7 order and labels cross month boundary (26..02)', () => {
    const h = makeHabit({ createdAt: '2026-11-01' });
    const store: Store = { habits: [h], log: {}, customExercises: {} };
    const s = buildStats(store, '2026-12-02');
    expect(s.last7.map((d) => d.dayLabel)).toEqual(['26', '27', '28', '29', '30', '01', '02']);
    expect(s.last7[0].key).toBe('2026-11-26');
    expect(s.last7[6].key).toBe('2026-12-02');
  });

  test('resetLog clears log while preserving habits and customExercises', () => {
    const h = makeHabit();
    const store: Store = {
      habits: [h],
      log: { '2026-11-09': { h1: true } },
      customExercises: { Chest: ['Landmine Press'] },
    };
    const cleared = resetLog(store);
    expect(cleared.log).toEqual({});
    expect(cleared.habits).toEqual([h]);
    expect(cleared.customExercises).toEqual({ Chest: ['Landmine Press'] });
  });
});
