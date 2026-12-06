import type { Habit, Store } from '../../types';
import {
  countCompleteDays,
  dayExercises,
  isHabitDone,
  lastWorkoutNames,
  setDone,
  writeDayExercises,
} from '../store';
import {
  computeBestStreak,
  computeHabitBestStreak,
  computeHabitStreak,
  computeStreak,
  isDayKept,
  restDaysUsed,
} from '../streaks';

const day = (n: number): string => `2026-11-${String(n).padStart(2, '0')}`; // 9 = Mon ... 15 = Sun

const makeHabit = (overrides: Partial<Habit> = {}): Habit => ({
  id: 'h1',
  name: 'Test',
  icon: 'drop',
  category: 'Custom',
  type: 'normal',
  days: [0, 1, 2, 3, 4, 5, 6],
  reminder: '07:15',
  intervalNum: 1,
  intervalUnit: 'hours',
  windowFrom: '09:00',
  windowTo: '21:00',
  createdAt: day(9),
  ...overrides,
});

const makeStore = (partial: Partial<Store> = {}): Store => ({
  habits: [],
  log: {},
  customExercises: {},
  ...partial,
});

describe('streaks & completion rules (ported from test-streaks.js)', () => {
  const gymHabit = () => makeHabit({ id: 'g', name: 'Gym', category: 'Gym', type: 'gym' });
  const gymDone = () => ({ g: { Bench: true } });

  test('Bug 1: computeHabitStreak walks forwards from createdAt', () => {
    const g = gymHabit();

    // Mon/Tue done, Wed/Thu missed, Fri done, Sat missed, Sun not yet -> 0
    const s1 = makeStore({
      habits: [g],
      log: { [day(9)]: gymDone(), [day(10)]: gymDone(), [day(13)]: gymDone() },
    });
    expect(computeHabitStreak(s1, g, day(15))).toBe(0);

    // Same week, but Sunday is done as well -> 1
    const s2 = makeStore({
      habits: [g],
      log: { [day(9)]: gymDone(), [day(10)]: gymDone(), [day(13)]: gymDone(), [day(15)]: gymDone() },
    });
    expect(computeHabitStreak(s2, g, day(15))).toBe(1);

    // Mon/Tue done, Wed/Thu missed (2 rest days), Fri done -> streak on Friday is 3
    expect(computeHabitStreak(s1, g, day(13))).toBe(3);

    // Normal habit: one missed scheduled day resets it to 0
    const h = makeHabit();
    const s3 = makeStore({
      habits: [h],
      log: { [day(9)]: { h1: true }, [day(10)]: { h1: true } },
    });
    expect(computeHabitStreak(s3, h, day(15))).toBe(0);
  });

  test('Bug 2: restDaysUsed never returns more than 2', () => {
    const g = gymHabit();
    const store = makeStore({ habits: [g], log: {} });
    expect(restDaysUsed(store, day(15))).toBe(2);
  });

  test('Bug 6: day streak keeps going when gym habit rests twice, breaks on third miss', () => {
    const water = makeHabit({ id: 'w', name: 'Water', category: 'Water' });
    const gym = makeHabit({ id: 'g', name: 'Gym', category: 'Gym', type: 'gym', days: [0, 1, 2] });

    const s1 = makeStore({
      habits: [water, gym],
      log: {
        [day(9)]: { w: true },
        [day(10)]: { w: true },
        [day(11)]: { w: true, g: { Bench: true } },
        [day(12)]: { w: true },
        [day(13)]: { w: true },
        [day(14)]: { w: true },
      },
    });
    expect(computeStreak(s1, day(15))).toBe(6);
    expect(computeBestStreak(s1, day(15))).toBe(6);
    expect(computeHabitStreak(s1, gym, day(15))).toBe(1);
    expect(computeHabitStreak(s1, water, day(15))).toBe(6);

    // Control: third gym miss in the same week breaks Friday
    const gymMwf = makeHabit({ id: 'g', name: 'Gym', category: 'Gym', type: 'gym', days: [0, 2, 4] });
    const s2 = makeStore({
      habits: [water, gymMwf],
      log: {
        [day(9)]: { w: true },
        [day(10)]: { w: true },
        [day(11)]: { w: true },
        [day(12)]: { w: true },
        [day(13)]: { w: true },
        [day(14)]: { w: true },
      },
    });
    expect(computeStreak(s2, day(15))).toBe(1);
    expect(computeBestStreak(s2, day(15))).toBe(4);
  });

  test('Regression: unscheduled days are skipped and do not break streak', () => {
    const h = makeHabit({ days: [0, 2, 4] });
    const store = makeStore({
      habits: [h],
      log: { [day(9)]: { h1: true }, [day(11)]: { h1: true }, [day(13)]: { h1: true } },
    });
    expect(computeHabitStreak(store, h, day(15))).toBe(3);
  });

  test('Gym day is done only from that day own exercise list', () => {
    const g = gymHabit();
    const empty = makeStore({ habits: [g], log: {} });
    expect(isHabitDone(empty, g, day(9))).toBe(false);

    const partial = makeStore({
      habits: [g],
      log: { [day(9)]: { g: { 'Bench Press': true, Squat: false } } },
    });
    expect(isHabitDone(partial, g, day(9))).toBe(false);

    const completed = setDone(partial, g, day(9), true, 'Squat');
    expect(isHabitDone(completed, g, day(9))).toBe(true);
    // Original store must not be mutated
    expect(isHabitDone(partial, g, day(9))).toBe(false);
  });

  test('writeDayExercises preserves ticks for staying names and removes empty list', () => {
    const g = gymHabit();
    const store = makeStore({
      habits: [g],
      log: { [day(9)]: { g: { 'Bench Press': true, Squat: false } } },
    });
    const prev = { 'Bench Press': true, Squat: false };
    const updated = writeDayExercises(store, day(9), 'g', ['Bench Press', 'Deadlift'], prev);
    expect(updated.log[day(9)].g).toEqual({ 'Bench Press': true, Deadlift: false });
    expect(store.log[day(9)].g).toEqual({ 'Bench Press': true, Squat: false });

    const cleared = writeDayExercises(updated, day(9), 'g', [], null);
    expect(dayExercises(cleared, day(9), 'g')).toEqual([]);
  });

  test('lastWorkoutNames finds most recent earlier list', () => {
    const g = gymHabit();
    const store = makeStore({
      habits: [g],
      log: {
        [day(9)]: { g: { 'Bench Press': true } },
        [day(10)]: { g: { Squat: true, Lunges: false } },
        [day(11)]: {},
      },
    });
    expect(lastWorkoutNames(store, 'g', day(11))).toEqual(['Squat', 'Lunges']);
    expect(lastWorkoutNames(store, 'none', day(11))).toBeNull();
  });

  test('countCompleteDays counts only fully completed scheduled days', () => {
    const h = makeHabit();
    const store = makeStore({
      habits: [h],
      log: { [day(9)]: { h1: true }, [day(10)]: { h1: true }, [day(11)]: { h1: false } },
    });
    expect(countCompleteDays(store)).toBe(2);
  });
});

describe('additional streak edge cases', () => {
  test('today not counting as a miss keeps ongoing streak', () => {
    const h = makeHabit({ createdAt: day(9) });
    const store = makeStore({
      habits: [h],
      log: { [day(9)]: { h1: true }, [day(10)]: { h1: true } },
    });
    // Day 11 (Wednesday) is today and not done yet -> streak stays 2
    expect(computeStreak(store, day(11))).toBe(2);
    expect(computeHabitStreak(store, h, day(11))).toBe(2);
  });

  test('week boundary Sunday (day 15) to Monday (day 16) resets gym rest-day allowance', () => {
    const g = makeHabit({ id: 'g', name: 'Gym', category: 'Gym', type: 'gym', createdAt: day(9) });
    // Week 1 (Nov 9-15): missed Mon (9) and Tue (10) -> 2 misses used, Wed-Sun done (5 days)
    // Week 2 (Nov 16-22): missed Mon (16) and Tue (17) -> 2 misses in new week, Wed (18) done
    const store = makeStore({
      habits: [g],
      log: {
        [day(11)]: { g: { Squat: true } },
        [day(12)]: { g: { Squat: true } },
        [day(13)]: { g: { Squat: true } },
        [day(14)]: { g: { Squat: true } },
        [day(15)]: { g: { Squat: true } },
        [day(18)]: { g: { Squat: true } },
      },
    });
    expect(isDayKept(store, day(15))).toBe(true);
    expect(isDayKept(store, day(16))).toBe(true);
    expect(isDayKept(store, day(17))).toBe(true);
    expect(computeHabitStreak(store, g, day(18))).toBe(6);
    expect(computeHabitBestStreak(store, g, day(18))).toBe(6);
  });

  test('habit created mid-week does not count earlier days in that week', () => {
    const h = makeHabit({ id: 'h1', createdAt: day(12) }); // Thursday Nov 12
    const store = makeStore({
      habits: [h],
      log: {
        [day(12)]: { h1: true },
        [day(13)]: { h1: true },
      },
    });
    expect(isDayKept(store, day(9))).toBe(false);
    expect(computeStreak(store, day(13))).toBe(2);
    expect(computeHabitStreak(store, h, day(13))).toBe(2);
  });
});
