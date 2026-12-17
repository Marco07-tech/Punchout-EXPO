import type { Store } from '../../types';
import {
  applyCategoryChange,
  applyHabitEdit,
  buildNewHabit,
  defaultFormValues,
  deleteHabitFromStore,
  formFromHabit,
  savedMessage,
  validateHabitForm,
} from '../habitForm';
import { fixHabit, MAX_HABITS } from '../store';

describe('habitForm pure logic', () => {
  test('defaultFormValues returns expected defaults', () => {
    expect(defaultFormValues()).toEqual({
      name: 'Water',
      category: 'Water',
      days: [],
      reminder: '07:15',
      intervalNum: '1',
      intervalUnit: 'hours',
      windowFrom: '09:00',
      windowTo: '21:00',
      alarm: false,
      targetCount: '1',
      weeklyGoal: undefined,
    });
  });

  test('applyCategoryChange updates auto-filled name and interval defaults', () => {
    const start = defaultFormValues();
    const step1 = applyCategoryChange(start, 'Gym', 'Water');
    expect(step1.values.name).toBe('Gym');
    expect(step1.lastAutoName).toBe('Gym');

    const step2 = applyCategoryChange(step1.values, 'Break from screen', step1.lastAutoName);
    expect(step2.values.name).toBe('Break from screen');
    expect(step2.values.intervalNum).toBe('30');
    expect(step2.values.intervalUnit).toBe('minutes');

    const step3 = applyCategoryChange(step2.values, 'Water', step2.lastAutoName);
    expect(step3.values.name).toBe('Water');
    expect(step3.values.intervalNum).toBe('1');
    expect(step3.values.intervalUnit).toBe('hours');

    const step4 = applyCategoryChange(step3.values, 'Custom', step3.lastAutoName);
    expect(step4.values.name).toBe('');
    expect(step4.lastAutoName).toBe('');
  });

  test('applyCategoryChange preserves user-typed custom name', () => {
    const custom = { ...defaultFormValues(), name: 'Morning Run' };
    const next = applyCategoryChange(custom, 'Gym', 'Water');
    expect(next.values.name).toBe('Morning Run');
    expect(next.values.category).toBe('Gym');
    expect(next.lastAutoName).toBe('Gym');

    // Switching again keeps user-typed name because it does not equal lastAutoName
    const next2 = applyCategoryChange(next.values, 'Code', next.lastAutoName);
    expect(next2.values.name).toBe('Morning Run');
  });

  test('validateHabitForm checks name, days, interval minimum, and 100-habit limit', () => {
    const base = { ...defaultFormValues(), days: [0, 1] };
    expect(validateHabitForm({ ...base, name: '   ' }, 0, false)).toBe(
      'Please enter a habit name.'
    );
    expect(validateHabitForm({ ...base, days: [] }, 0, false)).toBe('Select at least one day.');
    expect(
      validateHabitForm({ ...base, intervalNum: '10', intervalUnit: 'minutes' }, 0, false)
    ).toBe('Interval must be at least 15 minutes.');
    expect(validateHabitForm(base, MAX_HABITS, false)).toBe('Maximum of 100 habits reached.');
    // Editing is allowed even when at MAX_HABITS
    expect(validateHabitForm(base, MAX_HABITS, true)).toBeNull();
    expect(validateHabitForm(base, 0, false)).toBeNull();
  });

  test('buildNewHabit and applyHabitEdit produce valid habits passing fixHabit unchanged', () => {
    const values = {
      ...defaultFormValues(),
      name: '  Read  ',
      category: 'Study' as const,
      days: [4, 0, 2],
    };
    const created = buildNewHabit(values, '2026-11-09', () => 'h_new');
    expect(created.id).toBe('h_new');
    expect(created.createdAt).toBe('2026-11-09');
    expect(created.type).toBe('items');
    expect(created.days).toEqual([0, 2, 4]);
    expect(fixHabit(created, '2026-11-10')).toEqual(created);

    const edited = applyHabitEdit(created, {
      ...formFromHabit(created),
      name: 'Deep Study',
      days: [1, 3],
    });
    expect(edited.id).toBe('h_new');
    expect(edited.createdAt).toBe('2026-11-09');
    expect(edited.name).toBe('Deep Study');
    expect(edited.days).toEqual([1, 3]);
    expect(fixHabit(edited, '2026-11-10')).toEqual(edited);
  });

  test('savedMessage returns banner text only when not scheduled today', () => {
    // 2026-11-09 is Monday (0)
    expect(savedMessage([0, 2], '2026-11-09')).toBeNull();
    expect(savedMessage([2, 0], '2026-11-09')).toBeNull();
    expect(savedMessage([4, 2], '2026-11-09')).toBe('Saved. Scheduled for Wed, Fri. Not due today.');
  });

  test('deleteHabitFromStore removes habit and keeps log intact', () => {
    const h = buildNewHabit(
      { ...defaultFormValues(), days: [0] },
      '2026-11-09',
      () => 'h1'
    );
    const store: Store = {
      habits: [h],
      log: { '2026-11-09': { h1: true } },
      customExercises: {},
    };
    const next = deleteHabitFromStore(store, 'h1');
    expect(next.habits).toEqual([]);
    expect(next.log).toEqual({ '2026-11-09': { h1: true } });
  });
});
