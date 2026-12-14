import type { Habit, Store } from '../../types';
import { planAll, planNudges } from '../nudges';
import { planNotifications } from '../reminderPlan';

const makeHabit = (overrides: Partial<Habit> = {}): Habit => ({
  id: 'h1',
  name: 'Water',
  icon: 'drop',
  category: 'Water',
  type: 'normal',
  days: [0, 1, 2, 3, 4, 5, 6],
  reminder: '09:00',
  intervalNum: 1,
  intervalUnit: 'hours',
  windowFrom: '09:00',
  windowTo: '21:00',
  createdAt: '2026-12-14',
  ...overrides,
});

describe('notification planning local timezone invariants', () => {
  test('Water habit (09:00-21:00) planned at 08:00 local starts at exactly 09:00:00 local', () => {
    const water = makeHabit({
      id: 'w1',
      name: 'Water',
      category: 'Water',
      windowFrom: '09:00',
      windowTo: '21:00',
      intervalNum: 1,
      intervalUnit: 'hours',
    });
    const store: Store = { habits: [water], log: {}, customExercises: {} };
    const now = new Date(2026, 11, 14, 8, 0, 0, 0); // 2026-12-14 08:00:00 local

    const planned = planNotifications(store, now);
    expect(planned.length).toBeGreaterThan(0);

    const first = planned[0];
    expect(first.fireAt.getFullYear()).toBe(2026);
    expect(first.fireAt.getMonth()).toBe(11);
    expect(first.fireAt.getDate()).toBe(14);
    expect(first.fireAt.getHours()).toBe(9);
    expect(first.fireAt.getMinutes()).toBe(0);
    expect(first.fireAt.getSeconds()).toBe(0);
  });

  test('Code habit with reminder 09:00 fires at 09:00 local', () => {
    const code = makeHabit({
      id: 'c1',
      name: 'Code',
      category: 'Code',
      reminder: '09:00',
    });
    const store: Store = { habits: [code], log: {}, customExercises: {} };
    const now = new Date(2026, 11, 14, 8, 0, 0, 0);

    const planned = planNotifications(store, now);
    expect(planned.length).toBeGreaterThan(0);

    const first = planned[0];
    expect(first.fireAt.getFullYear()).toBe(2026);
    expect(first.fireAt.getMonth()).toBe(11);
    expect(first.fireAt.getDate()).toBe(14);
    expect(first.fireAt.getHours()).toBe(9);
    expect(first.fireAt.getMinutes()).toBe(0);
    expect(first.fireAt.getSeconds()).toBe(0);
  });

  test('nudge times fall inside 10:00 to 22:00 local', () => {
    const code = makeHabit({
      id: 'c1',
      name: 'Code',
      category: 'Code',
      reminder: '09:00',
    });
    const store: Store = { habits: [code], log: {}, customExercises: {} };
    const now = new Date(2026, 11, 14, 8, 0, 0, 0);

    const nudges = planNudges(store, now, true);
    expect(nudges.length).toBeGreaterThan(0);

    for (const n of nudges) {
      const mins = n.fireAt.getHours() * 60 + n.fireAt.getMinutes();
      expect(mins).toBeGreaterThanOrEqual(10 * 60);
      expect(mins).toBeLessThanOrEqual(22 * 60);
      expect(n.fireAt.getSeconds()).toBe(0);
    }
  });

  test('plan made at 23:50 local includes 09:00 tomorrow local', () => {
    const code = makeHabit({
      id: 'c1',
      name: 'Code',
      category: 'Code',
      reminder: '09:00',
    });
    const store: Store = { habits: [code], log: {}, customExercises: {} };
    const now = new Date(2026, 11, 14, 23, 50, 0, 0);

    const planned = planAll(store, now, true);
    const tomorrowNine = planned.find(
      (item) =>
        item.kind === 'habit' &&
        item.fireAt.getFullYear() === 2026 &&
        item.fireAt.getMonth() === 11 &&
        item.fireAt.getDate() === 15 &&
        item.fireAt.getHours() === 9 &&
        item.fireAt.getMinutes() === 0
    );
    expect(tomorrowNine).toBeDefined();
  });

  test('alarm item with reminder 09:00 fires at 09:00 local with alarm channel', () => {
    const gym = makeHabit({
      id: 'g1',
      name: 'Gym',
      category: 'Gym',
      type: 'gym',
      reminder: '09:00',
      alarm: true,
    });
    const store: Store = { habits: [gym], log: {}, customExercises: {} };
    const now = new Date(2026, 11, 14, 8, 0, 0, 0);

    const planned = planNotifications(store, now);
    expect(planned.length).toBeGreaterThan(0);
    expect(planned[0].kind).toBe('alarm');
    expect(planned[0].channelId).toBe('alarm-loud-v1');
    expect(planned[0].fireAt.getHours()).toBe(9);
    expect(planned[0].fireAt.getMinutes()).toBe(0);
    expect(planned[0].fireAt.getSeconds()).toBe(0);
  });
});
