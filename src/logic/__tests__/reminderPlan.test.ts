import { HABIT_MESSAGES, messageFor } from '../../notifications/messages';
import type { Habit, Store } from '../../types';
import { planNotifications, slotTimesFor } from '../reminderPlan';

const makeHabit = (overrides: Partial<Habit> = {}): Habit => ({
  id: 'h1',
  name: 'Code',
  icon: 'code',
  category: 'Code',
  type: 'normal',
  days: [0, 1, 2, 3, 4, 5, 6],
  reminder: '09:00',
  intervalNum: 1,
  intervalUnit: 'hours',
  windowFrom: '09:00',
  windowTo: '21:00',
  createdAt: '2026-11-09',
  ...overrides,
});

describe('reminderPlan', () => {
  test('returns empty array for an empty store', () => {
    const store: Store = { habits: [], log: {}, customExercises: {} };
    expect(planNotifications(store, new Date(2026, 10, 9, 8, 0, 0))).toEqual([]);
  });

  test('filters by weekday (Monday = 0) and createdAt', () => {
    // 2026-11-09 is Monday (0); 2026-11-10 is Tuesday (1)
    const habit = makeHabit({
      days: [1], // Tuesday only
      createdAt: '2026-11-10',
      reminder: '10:00',
    });
    expect(slotTimesFor(habit, '2026-11-09')).toEqual([]);
    expect(slotTimesFor(habit, '2026-11-10')).toEqual(['10:00']);
  });

  test('interval habit includes window end and enforces minimum 15-minute step', () => {
    const water = makeHabit({
      id: 'w1',
      name: 'Water',
      category: 'Water',
      windowFrom: '09:00',
      windowTo: '11:00',
      intervalNum: 1,
      intervalUnit: 'hours',
    });
    expect(slotTimesFor(water, '2026-11-09')).toEqual(['09:00', '10:00', '11:00']);

    const tooFast = makeHabit({
      id: 'w2',
      name: 'Water',
      category: 'Water',
      intervalNum: 10,
      intervalUnit: 'minutes',
    });
    expect(slotTimesFor(tooFast, '2026-11-09')).toEqual([]);
  });

  test('ignores earlier slots today and requires at least 30 seconds lead time', () => {
    const water = makeHabit({
      id: 'w1',
      name: 'Water',
      category: 'Water',
      windowFrom: '09:00',
      windowTo: '11:00',
      intervalNum: 1,
      intervalUnit: 'hours',
    });
    const store: Store = { habits: [water], log: {}, customExercises: {} };

    // 09:59:45 -> 10:00:00 is only 15s away (< 30s), so 10:00 is skipped today
    const now = new Date(2026, 10, 9, 9, 59, 45);
    const plan = planNotifications(store, now, { horizonDays: 1 });
    expect(plan.map((p) => p.id)).toEqual(['w1-2026-11-09-11:00']);
  });

  test('skips done habit today but includes it tomorrow', () => {
    const code = makeHabit({ id: 'c1', name: 'Code', reminder: '18:00' });
    const store: Store = {
      habits: [code],
      log: { '2026-11-09': { c1: true } },
      customExercises: {},
    };

    const plan = planNotifications(store, new Date(2026, 10, 9, 8, 0, 0), { horizonDays: 2 });
    expect(plan).toHaveLength(1);
    expect(plan[0].id).toBe('c1-2026-11-10-18:00');
    expect(plan[0].title).toBe('Code');
    expect(HABIT_MESSAGES.Code).toContain(plan[0].body);
    expect(plan[0].body).toBe(messageFor(code, '2026-11-10', 0));
  });

  test('sorts by time, breaks ties by habit order, and enforces cap of 44', () => {
    const first = makeHabit({ id: 'h1', name: 'First', reminder: '10:00' });
    const second = makeHabit({ id: 'h2', name: 'Second', reminder: '10:00' });
    const water = makeHabit({
      id: 'w1',
      name: 'Water',
      category: 'Water',
      windowFrom: '08:00',
      windowTo: '22:00',
      intervalNum: 30,
      intervalUnit: 'minutes',
    });
    const store: Store = { habits: [first, second, water], log: {}, customExercises: {} };

    const plan = planNotifications(store, new Date(2026, 10, 9, 7, 0, 0));
    expect(plan).toHaveLength(44);

    const tenAmItems = plan.filter(
      (p) => p.id.startsWith('h1-2026-11-09') || p.id.startsWith('h2-2026-11-09')
    );
    expect(tenAmItems.map((p) => p.habitId)).toEqual(['h1', 'h2']);
  });

  test('handles month and year boundaries cleanly', () => {
    const habit = makeHabit({
      id: 'ny',
      name: 'New Year',
      reminder: '08:00',
      createdAt: '2026-12-30',
    });
    const store: Store = { habits: [habit], log: {}, customExercises: {} };

    const plan = planNotifications(store, new Date(2026, 11, 30, 12, 0, 0), { horizonDays: 4 });
    expect(plan.map((p) => p.id)).toEqual([
      'ny-2026-12-31-08:00',
      'ny-2027-01-01-08:00',
      'ny-2027-01-02-08:00',
    ]);
  });
});
