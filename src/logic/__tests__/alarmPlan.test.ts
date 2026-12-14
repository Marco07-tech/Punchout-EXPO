import { CATEGORIES, type Habit, type Store } from '../../types';
import { planAll } from '../nudges';
import { alarmChannelFor, planNotifications } from '../reminderPlan';

const makeHabit = (overrides: Partial<Habit> = {}): Habit => ({
  id: 'h1',
  name: 'Gym',
  icon: 'gym',
  category: 'Gym',
  type: 'gym',
  days: [0, 1, 2, 3, 4, 5, 6],
  reminder: '09:00',
  intervalNum: 1,
  intervalUnit: 'hours',
  windowFrom: '09:00',
  windowTo: '21:00',
  createdAt: '2026-12-14',
  alarm: true,
  ...overrides,
});

describe('alarmChannelFor and alarm planning', () => {
  test('selects correct channel for every category and returns null when off or interval', () => {
    for (const cat of CATEGORIES) {
      const type = cat === 'Gym' ? 'gym' : cat === 'Study' ? 'items' : 'normal';
      const offHabit = makeHabit({ category: cat, type, alarm: false });
      expect(alarmChannelFor(offHabit)).toBeNull();

      const onHabit = makeHabit({ category: cat, type, alarm: true });
      if (cat === 'Water' || cat === 'Break from screen') {
        expect(alarmChannelFor(onHabit)).toBeNull();
      } else if (cat === 'Gym' || cat === 'Study') {
        expect(alarmChannelFor(onHabit)).toBe('alarm-loud-v1');
      } else {
        expect(alarmChannelFor(onHabit)).toBe('alarm-soft-v1');
      }
    }
  });

  test('alarm habit produces exactly one item per slot (replaces reminder) and keeps sorted order', () => {
    const gym = makeHabit({ id: 'g1', name: 'Gym', category: 'Gym', type: 'gym', reminder: '09:00', alarm: true });
    const code = makeHabit({ id: 'c1', name: 'Code', category: 'Code', type: 'normal', reminder: '10:00', alarm: false });
    const store: Store = { habits: [code, gym], log: {}, customExercises: {} };
    const now = new Date(2026, 11, 14, 8, 0, 0);

    const planned = planNotifications(store, now, { horizonDays: 1 });
    expect(planned).toHaveLength(2);
    expect(planned[0]).toMatchObject({
      habitId: 'g1',
      kind: 'alarm',
      alarm: true,
      channelId: 'alarm-loud-v1',
    });
    expect(planned[1]).toMatchObject({
      habitId: 'c1',
      kind: 'habit',
      alarm: false,
      channelId: null,
    });

    // Combined planAll keeps 1 item per day (7 over 7-day horizon, not 14) and counts them toward cap
    const all = planAll(store, now, false);
    expect(all.filter((i) => i.habitId === 'g1')).toHaveLength(7);
  });

  test('done-today skipping works for alarm habits and turning alarm off updates plan', () => {
    const gym = makeHabit({ id: 'g1', name: 'Gym', category: 'Gym', type: 'gym', reminder: '09:00', alarm: true });
    const storeDone: Store = {
      habits: [gym],
      log: { '2026-12-14': { g1: { 'Bench Press': true } } },
      customExercises: {},
    };
    const now = new Date(2026, 11, 14, 8, 0, 0);

    const plannedDone = planNotifications(storeDone, now, { horizonDays: 2 });
    expect(plannedDone).toHaveLength(1);
    expect(plannedDone[0].id).toBe('g1-2026-12-15-09:00');

    const gymOff = { ...gym, alarm: false };
    const plannedOff = planNotifications({ habits: [gymOff], log: {}, customExercises: {} }, now, { horizonDays: 1 });
    expect(plannedOff[0]).toMatchObject({ kind: 'habit', alarm: false, channelId: null });
  });
});
