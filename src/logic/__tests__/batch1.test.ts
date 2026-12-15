import { buildReceiptData, formatReceiptAccessibleText } from '../receipt';
import { buildStats } from '../stats';
import {
  MAX_NOTE_LENGTH,
  allDoneToday,
  emptyStore,
  habitNote,
  isHabitDone,
  isHabitSkipped,
  moveHabitOrder,
  sanitizeLog,
  setDone,
  setHabitNote,
  setSkipped,
} from '../store';
import { computeHabitStreak, computeStreak } from '../streaks';
import type { Habit, Store } from '../../types';

function makeHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: 'h1',
    name: 'Read',
    icon: 'book',
    category: 'Custom',
    type: 'normal',
    days: [0, 1, 2, 3, 4, 5, 6],
    reminder: '08:00',
    intervalNum: 1,
    intervalUnit: 'hours',
    windowFrom: '09:00',
    windowTo: '21:00',
    createdAt: '2026-12-01',
    ...overrides,
  };
}

describe('skip today, notes, and habit reordering', () => {
  test('setSkipped preserves streak, unlocks allDoneToday, and clears done ticks', () => {
    const h1 = makeHabit({ id: 'h1', name: 'Read' });
    const h2 = makeHabit({ id: 'h2', name: 'Code', category: 'Code' });
    let store: Store = { ...emptyStore(), habits: [h1, h2] };

    // Day 1 & Day 2: both done -> streak = 2
    store = setDone(store, h1, '2026-12-01', true);
    store = setDone(store, h2, '2026-12-01', true);
    store = setDone(store, h1, '2026-12-02', true);
    store = setDone(store, h2, '2026-12-02', true);

    // Day 3: h1 done, h2 skipped -> streak preserved (h1 = 3, h2 = 2), overall = 3, allDoneToday = true
    store = setDone(store, h1, '2026-12-03', true);
    store = setSkipped(store, h2, '2026-12-03', true);

    expect(isHabitSkipped(store, 'h2', '2026-12-03')).toBe(true);
    expect(isHabitDone(store, h2, '2026-12-03')).toBe(false);
    expect(allDoneToday(store, '2026-12-03')).toBe(true);
    expect(computeHabitStreak(store, h1, '2026-12-03')).toBe(3);
    expect(computeHabitStreak(store, h2, '2026-12-03')).toBe(2);
    expect(computeStreak(store, '2026-12-03')).toBe(3);

    // Stats excludes skipped day from h2 denominator so 2/2 = 100%
    const stats = buildStats(store, '2026-12-03');
    const h2Row = stats.habitRows.find((r) => r.id === 'h2');
    expect(h2Row?.rate30).toBe(100);

    // Ticking h2 done un-skips it
    store = setDone(store, h2, '2026-12-03', true);
    expect(isHabitSkipped(store, 'h2', '2026-12-03')).toBe(false);
    expect(isHabitDone(store, h2, '2026-12-03')).toBe(true);
  });

  test('setHabitNote trims, caps at MAX_NOTE_LENGTH, survives sanitizeLog, and prints on receipt', () => {
    const h1 = makeHabit({ id: 'h1', name: 'Run' });
    let store: Store = { ...emptyStore(), habits: [h1] };

    store = setDone(store, h1, '2026-12-05', true);
    store = setHabitNote(store, 'h1', '2026-12-05', '   5 km morning run   ');
    expect(habitNote(store, 'h1', '2026-12-05')).toBe('5 km morning run');

    const cleaned = sanitizeLog(store.log);
    expect(habitNote({ ...store, log: cleaned }, 'h1', '2026-12-05')).toBe('5 km morning run');

    const receipt = buildReceiptData(store, '2026-12-05');
    expect(receipt.items[0].note).toBe('5 km morning run');
    expect(formatReceiptAccessibleText(receipt)).toContain('5 km morning run');

    const longNote = 'a'.repeat(MAX_NOTE_LENGTH + 50);
    store = setHabitNote(store, 'h1', '2026-12-05', longNote);
    expect(habitNote(store, 'h1', '2026-12-05')).toHaveLength(MAX_NOTE_LENGTH);

    store = setHabitNote(store, 'h1', '2026-12-05', '   ');
    expect(habitNote(store, 'h1', '2026-12-05')).toBe('');
  });

  test('moveHabitOrder swaps adjacent scheduled habits and respects boundaries', () => {
    const h1 = makeHabit({ id: 'h1', name: 'First' });
    const h2 = makeHabit({ id: 'h2', name: 'Second' });
    const h3 = makeHabit({ id: 'h3', name: 'Third' });
    const store: Store = { ...emptyStore(), habits: [h1, h2, h3] };

    const movedDown = moveHabitOrder(store, 'h1', 'down', '2026-12-05');
    expect(movedDown.habits.map((h) => h.id)).toEqual(['h2', 'h1', 'h3']);

    const movedUp = moveHabitOrder(movedDown, 'h1', 'up', '2026-12-05');
    expect(movedUp.habits.map((h) => h.id)).toEqual(['h1', 'h2', 'h3']);

    // Boundary no-ops
    expect(moveHabitOrder(store, 'h1', 'up', '2026-12-05').habits.map((h) => h.id)).toEqual([
      'h1',
      'h2',
      'h3',
    ]);
    expect(moveHabitOrder(store, 'h3', 'down', '2026-12-05').habits.map((h) => h.id)).toEqual([
      'h1',
      'h2',
      'h3',
    ]);
  });
});
