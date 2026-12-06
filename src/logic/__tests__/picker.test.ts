import type { Habit, Store } from '../../types';
import {
  addCustomExercise,
  cleanCustomName,
  filterItems,
  groupItems,
  GYM_LIBRARY,
  libraryFor,
  pickerTexts,
  slipCount,
  slipLines,
  STUDY_LIBRARY,
  tally,
  toggleName,
} from '../picker';

const makeHabit = (overrides: Partial<Habit> = {}): Habit => ({
  id: 'h1',
  name: 'Gym',
  icon: 'gym',
  category: 'Gym',
  type: 'gym',
  days: [0, 1, 2],
  reminder: '07:15',
  intervalNum: 1,
  intervalUnit: 'hours',
  windowFrom: '09:00',
  windowTo: '21:00',
  createdAt: '2026-11-09',
  ...overrides,
});

const emptyStore = (): Store => ({
  habits: [],
  log: {},
  customExercises: {},
});

describe('picker pure logic', () => {
  test('libraryFor chooses Study vs Gym library', () => {
    expect(libraryFor(makeHabit({ category: 'Study', type: 'items' }))).toBe(STUDY_LIBRARY);
    expect(libraryFor(makeHabit({ category: 'Gym', type: 'gym' }))).toBe(GYM_LIBRARY);
    expect(libraryFor(null)).toBe(GYM_LIBRARY);
  });

  test('pickerTexts returns exact strings for study and gym modes', () => {
    const gym = pickerTexts(false);
    expect(gym.title).toBe('Select exercises');
    expect(gym.confirmLabel).toBe('Confirm exercises');
    expect(gym.addCustomPromptTitle).toBe('Exercise name (no sets or reps):');

    const study = pickerTexts(true);
    expect(study.title).toBe('Select topics');
    expect(study.confirmLabel).toBe('Confirm topics');
    expect(study.addCustomPromptTitle).toBe('Topic name:');
  });

  test('groupItems puts built-in items first, then custom items without duplicates', () => {
    const custom = { Chest: ['Bench Press', 'Landmine Press', 'Cable Fly'] };
    const result = groupItems(GYM_LIBRARY, custom, 'Chest');
    expect(result.slice(0, GYM_LIBRARY.Chest.length)).toEqual(GYM_LIBRARY.Chest);
    expect(result.slice(GYM_LIBRARY.Chest.length)).toEqual(['Landmine Press', 'Cable Fly']);
    expect(result.filter((x) => x === 'Bench Press')).toHaveLength(1);
  });

  test('filterItems performs case-insensitive contains match on trimmed query', () => {
    expect(filterItems(['Bench Press', 'Incline Press', 'Squat'], '  press ')).toEqual([
      'Bench Press',
      'Incline Press',
    ]);
    expect(filterItems(['Bench Press', 'Squat'], '   ')).toEqual(['Bench Press', 'Squat']);
  });

  test('cleanCustomName trims and limits to 40 chars, returning null when empty', () => {
    expect(cleanCustomName('   ')).toBeNull();
    expect(cleanCustomName('  Deadlift  ')).toBe('Deadlift');
    expect(cleanCustomName('  ' + 'X'.repeat(50))).toHaveLength(40);
  });

  test('addCustomExercise enforces unsafe keys, duplicates, 100 per group, and 50 groups', () => {
    const base = emptyStore();

    const unsafe = addCustomExercise(base, '__proto__', 'Squat');
    expect(unsafe.ok).toBe(false);

    const empty = addCustomExercise(base, 'Chest', '   ');
    expect(empty.ok).toBe(false);

    const added = addCustomExercise(base, 'Chest', '  Landmine Press  ');
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(added.name).toBe('Landmine Press');
    expect(added.store.customExercises.Chest).toEqual(['Landmine Press']);

    // Duplicate refusal
    const dup = addCustomExercise(added.store, 'Chest', 'Landmine Press');
    expect(dup.ok).toBe(false);

    // 100 per group limit
    const fullGroupStore: Store = {
      ...base,
      customExercises: {
        Chest: Array.from({ length: 100 }, (_, i) => `Ex ${i}`),
      },
    };
    expect(addCustomExercise(fullGroupStore, 'Chest', 'Ex 101').ok).toBe(false);

    // 50 groups limit
    const fiftyGroups: Record<string, string[]> = {};
    for (let i = 0; i < 50; i++) fiftyGroups[`G${i}`] = ['Item'];
    const fullGroupsStore: Store = { ...base, customExercises: fiftyGroups };
    expect(addCustomExercise(fullGroupsStore, 'NewGroup', 'Item').ok).toBe(false);
    // Adding to an existing group among the 50 still works
    expect(addCustomExercise(fullGroupsStore, 'G0', 'Item 2').ok).toBe(true);
  });

  test('toggleName returns a new immutable array', () => {
    const s0 = ['Bench Press'];
    const s1 = toggleName(s0, 'Squat');
    expect(s0).toEqual(['Bench Press']);
    expect(s1).toEqual(['Bench Press', 'Squat']);
    const s2 = toggleName(s1, 'Bench Press');
    expect(s2).toEqual(['Squat']);
  });

  test('slipLines, slipCount, and tally format like the original', () => {
    const selected = ['Bench Press', 'Squat', 'Deadlift'];
    expect(slipLines(selected)).toEqual(['01. BENCH PRESS', '02. SQUAT', '03. DEADLIFT']);
    expect(slipCount(selected)).toBe('3 selected');
    expect(tally(selected)).toBe('03 ITEMS');
  });
});
