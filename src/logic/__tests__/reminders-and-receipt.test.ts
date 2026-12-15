import type { Habit, Store } from '../../types';
import { buildReceiptData, dayWord, formatReceiptAccessibleText } from '../receipt';
import { computeNextSlots, isIntervalCat } from '../reminders';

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
  windowTo: '12:00',
  createdAt: '2026-11-09',
  ...overrides,
});

describe('reminders', () => {
  test('isIntervalCat is true only for Water and Break from screen', () => {
    expect(isIntervalCat('Water')).toBe(true);
    expect(isIntervalCat('Break from screen')).toBe(true);
    expect(isIntervalCat('Gym')).toBe(false);
    expect(isIntervalCat('Study')).toBe(false);
    expect(isIntervalCat('Custom')).toBe(false);
  });

  test('computeNextSlots generates slots between windowFrom and windowTo on scheduled days', () => {
    const water = makeHabit();
    const monday = new Date(2026, 10, 9, 8, 0, 0);
    expect(computeNextSlots(water, monday)).toEqual([
      '2026-11-09-09:00',
      '2026-11-09-10:00',
      '2026-11-09-11:00',
      '2026-11-09-12:00',
    ]);

    const screenBreak = makeHabit({
      id: 'b1',
      name: 'Break from screen',
      category: 'Break from screen',
      intervalNum: 30,
      intervalUnit: 'minutes',
      windowFrom: '09:00',
      windowTo: '10:00',
      days: [0], // Monday only
    });
    expect(computeNextSlots(screenBreak, monday)).toEqual([
      '2026-11-09-09:00',
      '2026-11-09-09:30',
      '2026-11-09-10:00',
    ]);

    // Unscheduled Tuesday -> []
    const tuesday = new Date(2026, 10, 10, 8, 0, 0);
    expect(computeNextSlots(screenBreak, tuesday)).toEqual([]);

    // Step < 15 minutes -> []
    const invalidStep = makeHabit({ intervalNum: 10, intervalUnit: 'minutes' });
    expect(computeNextSlots(invalidStep, monday)).toEqual([]);
  });
});

describe('receipt', () => {
  test('dayWord uses singular for 1 and plural otherwise', () => {
    expect(dayWord(1)).toBe(' DAY');
    expect(dayWord(0)).toBe(' DAYS');
    expect(dayWord(2)).toBe(' DAYS');
    expect(dayWord(15)).toBe(' DAYS');
  });

  test('buildReceiptData formats date line as weekday, 2-digit day, short month', () => {
    const store: Store = { habits: [], log: {}, customExercises: {} };
    // Month & weekday boundary: Sunday 31 Jan 2027 -> "SUN, 31 JAN"
    expect(buildReceiptData(store, '2027-01-31').dateLine).toBe('SUN, 31 JAN');
    // Monday 1 Feb 2027 -> "MON, 01 FEB"
    expect(buildReceiptData(store, '2027-02-01').dateLine).toBe('MON, 01 FEB');
    // Thursday 12 Nov 2026 -> "THU, 12 NOV"
    expect(buildReceiptData(store, '2026-11-12').dateLine).toBe('THU, 12 NOV');
  });

  test('buildReceiptData returns structured receipt for normal, gym, and incomplete habits', () => {
    const water = makeHabit({ id: 'w', name: 'Water' });
    const gym = makeHabit({ id: 'g', name: 'Gym', category: 'Gym', type: 'gym', icon: 'gym' });
    const code = makeHabit({ id: 'c', name: 'Code', category: 'Code', type: 'normal', icon: 'code' });
    const store: Store = {
      habits: [water, gym, code],
      log: {
        '2026-11-09': {
          w: true,
          g: { 'Bench Press': true, Squat: true, Deadlift: true },
        },
      },
      customExercises: {},
    };

    const receipt = buildReceiptData(store, '2026-11-09');
    expect(receipt.title).toBe('PUNCHOUT');
    expect(receipt.dateLine).toBe('MON, 09 NOV');
    expect(receipt.items).toEqual([
      { id: 'w', name: 'Water', done: true, skipped: false, note: '', items: [] },
      {
        id: 'g',
        name: 'Gym',
        done: true,
        skipped: false,
        note: '',
        items: ['Bench Press', 'Squat', 'Deadlift'],
      },
      { id: 'c', name: 'Code', done: false, skipped: false, note: '', items: [] },
    ]);
    expect(receipt.doneSummary).toBe('2 of 3 done');
    expect(receipt.streakText).toBe('0 DAYS streak');
    expect(receipt.footer).toBe('See you tomorrow.');
    expect(formatReceiptAccessibleText(receipt)).toContain('Done: Gym — Bench Press, Squat, Deadlift');
  });
});
