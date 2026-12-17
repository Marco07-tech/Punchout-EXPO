import {
  emptyStore,
  fixHabit,
  habitCount,
  isHabitDone,
  makeId,
  MAX_HABITS,
  MAX_LOG_DAYS,
  sanitizeCustomExercises,
  sanitizeLog,
  sanitizeStore,
  setDone,
  setHabitCount,
} from '../store';

describe('store sanitization and immutability', () => {
  test('emptyStore returns empty structure', () => {
    expect(emptyStore()).toEqual({ habits: [], log: {}, customExercises: {} });
  });

  test('makeId produces valid ids matching /^[a-zA-Z0-9_-]{1,40}$/', () => {
    const id = makeId(1700000000000, 'abc12');
    expect(id).toMatch(/^[a-zA-Z0-9_-]{1,40}$/);
  });

  test('fixHabit trims name to 100, dedupes & sorts days, enforces interval rules and defaults', () => {
    const h1 = fixHabit(
      {
        name: '  ' + 'A'.repeat(120) + '  ',
        category: 'Water',
        days: [4, 0, 4, 99, -1, '2'],
        intervalNum: 10,
        intervalUnit: 'minutes', // < 15 minutes -> falls back to default (1 for Water)
      },
      '2026-11-09'
    );
    expect(h1).not.toBeNull();
    expect(h1!.name).toHaveLength(100);
    expect(h1!.days).toEqual([0, 2, 4]);
    expect(h1!.intervalNum).toBe(1);
    expect(h1!.intervalUnit).toBe('minutes');
    expect(h1!.createdAt).toBe('2026-11-09');

    const h2 = fixHabit({ name: 'Screen break', category: 'Break from screen', days: [0] }, '2026-11-09');
    expect(h2!.intervalNum).toBe(30);
    expect(h2!.intervalUnit).toBe('minutes');

    const h3 = fixHabit({ name: 'Water', category: 'Water', days: [0], intervalNum: 2000 }, '2026-11-09');
    expect(h3!.intervalNum).toBe(1); // > 1440 falls back to 1
    expect(h3!.intervalUnit).toBe('hours');
  });

  test('sanitizeStore replaces duplicate habit ids and caps at MAX_HABITS', () => {
    const many = Array.from({ length: MAX_HABITS + 10 }, (_, i) => ({
      id: 'dup',
      name: `Habit ${i}`,
      days: [0],
    }));
    const store = sanitizeStore({ habits: many, log: {}, customExercises: {} }, '2026-11-09');
    expect(store.habits).toHaveLength(MAX_HABITS);
    const ids = new Set(store.habits.map((h) => h.id));
    expect(ids.size).toBe(MAX_HABITS);
  });

  test('sanitizeLog drops poison keys, bad dates, and trims to last MAX_LOG_DAYS', () => {
    const rawLog: Record<string, unknown> = {
      'not-a-date': { h1: true },
      '2026-11-09': JSON.parse('{"__proto__": true, "constructor": true, "h1": true, "h2": {"__proto__": true, "Bench": true, "Bad": "yes"}}'),
    };

    // Add MAX_LOG_DAYS + 5 valid date entries
    for (let i = 0; i < MAX_LOG_DAYS + 5; i++) {
      const y = 2020 + Math.floor(i / 360);
      const m = String((Math.floor(i / 28) % 12) + 1).padStart(2, '0');
      const d = String((i % 28) + 1).padStart(2, '0');
      rawLog[`${y}-${m}-${d}`] = { h1: true };
    }

    const clean = sanitizeLog(rawLog);
    expect('not-a-date' in clean).toBe(false);
    expect(Object.keys(clean).length).toBeLessThanOrEqual(MAX_LOG_DAYS);
  });

  test('sanitizeLog keeps the most recent MAX_LOG_DAYS even when keys are out of order', () => {
    const rawLog: Record<string, unknown> = {
      '2026-12-31': { h1: true },
    };
    for (let i = 0; i < MAX_LOG_DAYS + 5; i++) {
      const y = 2015 + Math.floor(i / 336);
      const m = String((Math.floor(i / 28) % 12) + 1).padStart(2, '0');
      const d = String((i % 28) + 1).padStart(2, '0');
      rawLog[`${y}-${m}-${d}`] = { h1: true };
    }

    const clean = sanitizeLog(rawLog);
    expect(Object.keys(clean)).toHaveLength(MAX_LOG_DAYS);
    expect(clean['2026-12-31']).toEqual({ h1: true });
    expect(clean['2015-01-01']).toBeUndefined();
  });

  test('sanitizeCustomExercises enforces trimmed, <=40 chars, deduped, max 100/group, max 50 groups', () => {
    const raw: Record<string, unknown> = {};
    for (let g = 0; g < 60; g++) {
      raw[`Group${g}`] = ['Squat', '  Squat  ', '', 'X'.repeat(41), ...Array.from({ length: 110 }, (_, i) => `Ex${i}`)];
    }
    const clean = sanitizeCustomExercises(raw);
    expect(Object.keys(clean)).toHaveLength(50);
    expect(clean.Group0).toHaveLength(100);
    expect(clean.Group0[0]).toBe('Squat');
    expect(clean.Group0.includes('X'.repeat(41))).toBe(false);
  });

  test('setDone does not mutate input store', () => {
    const h = fixHabit({ id: 'h1', name: 'Read', days: [0, 1, 2] }, '2026-11-09')!;
    const s0 = { habits: [h], log: {}, customExercises: {} };
    const s1 = setDone(s0, h, '2026-11-09', true);
    expect(s0.log).toEqual({});
    expect(s1.log['2026-11-09']).toEqual({ h1: true });
    const s2 = setDone(s1, h, '2026-11-09', false);
    expect(s2.log).toEqual({});
  });

  test('counter habits track numeric counts up to targetCount and survive sanitizeLog', () => {
    const h = fixHabit(
      { id: 'w1', name: 'Water', category: 'Water', days: [0, 1, 2, 3, 4, 5, 6], targetCount: 8, weeklyGoal: 5 },
      '2026-11-09'
    )!;
    expect(h.targetCount).toBe(8);
    expect(h.weeklyGoal).toBe(5);

    let s = { habits: [h], log: {}, customExercises: {} };
    s = setHabitCount(s, h, '2026-11-09', 3);
    expect(habitCount(s, h, '2026-11-09')).toBe(3);
    expect(isHabitDone(s, h, '2026-11-09')).toBe(false);

    s = setHabitCount(s, h, '2026-11-09', 8);
    expect(isHabitDone(s, h, '2026-11-09')).toBe(true);
    expect(sanitizeLog(s.log)['2026-11-09']).toEqual({ w1: 8 });
  });
});
