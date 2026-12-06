import type { Habit, Store } from '../types';
import { pad2 } from './dates';
import { isSafeKey } from './store';

export type PickerLibrary = Record<string, readonly string[]>;

export const GYM_LIBRARY: PickerLibrary = {
  Chest: [
    'Bench Press',
    'Incline Press',
    'Chest Fly',
    'Push-ups',
    'Cable Crossover',
    'Dips',
    'Decline Bench',
    'Dumbbell Pullover',
  ],
  Back: ['Lat Pulldown', 'Barbell Row', 'Seated Row', 'Pull-ups', 'Deadlift', 'Face Pull'],
  Shoulders: [
    'Shoulder Press',
    'Lateral Raise',
    'Front Raise',
    'Rear Delt Fly',
    'Shrugs',
    'Arnold Press',
  ],
  Arms: ['Barbell Curl', 'Hammer Curl', 'Triceps Pushdown', 'Skull Crusher', 'Preacher Curl', 'Dips'],
  Legs: ['Squat', 'Leg Press', 'Lunges', 'Leg Curl', 'Leg Extension', 'Calf Raise'],
  Core: ['Plank', 'Crunches', 'Leg Raise', 'Russian Twist', 'Cable Crunch', 'Mountain Climbers'],
  Cardio: ['Treadmill', 'Cycling', 'Rowing', 'Skipping Rope', 'Stair Climber', 'Elliptical'],
};

export const STUDY_LIBRARY: PickerLibrary = {
  'Core subjects': [
    'Mathematics',
    'Physics',
    'Chemistry',
    'Biology',
    'English',
    'Hindi',
    'Social Science',
    'Economics',
  ],
  'Computer and tech': [
    'Programming',
    'Data Structures and Algorithms',
    'Web Development',
    'Databases',
    'Computer Networks',
    'Operating Systems',
  ],
  'Exam prep': [
    'Previous year papers',
    'Mock test',
    'Revision',
    'Notes making',
    'Current affairs',
    'Aptitude and reasoning',
  ],
  Skills: ['Language learning', 'Book reading', 'Writing practice', 'Online course'],
};

export interface PickerTexts {
  title: string;
  groupLabel: string;
  helper: string;
  confirmLabel: string;
  policyFooter: string;
  searchPlaceholder: string;
  addCustomPromptTitle: string;
}

/** Choose the Study or Gym library based on the habit. */
export function libraryFor(habit: Habit | null | undefined): PickerLibrary {
  return habit && (habit.category === 'Study' || habit.type === 'items')
    ? STUDY_LIBRARY
    : GYM_LIBRARY;
}

/** Return the exact UI strings for Study ("topics") or Gym ("exercises") mode. */
export function pickerTexts(isStudy: boolean): PickerTexts {
  if (isStudy) {
    return {
      title: 'Select topics',
      groupLabel: '[1] Subject / topic group',
      helper: 'Select topics only.',
      confirmLabel: 'Confirm topics',
      policyFooter: '*** Store policy: topics only ***',
      searchPlaceholder: 'Search topics...',
      addCustomPromptTitle: 'Topic name:',
    };
  }
  return {
    title: 'Select exercises',
    groupLabel: '[1] Department / muscle group',
    helper: 'Select names only. No sets, reps or weights.',
    confirmLabel: 'Confirm exercises',
    policyFooter: '*** Store policy: no sets / reps logged here ***',
    searchPlaceholder: 'Search exercises...',
    addCustomPromptTitle: 'Exercise name (no sets or reps):',
  };
}

/** Return built-in items for `group` followed by any custom items, with no duplicates. */
export function groupItems(
  library: PickerLibrary,
  customExercises: Record<string, string[]>,
  group: string
): string[] {
  const base = (library[group] || []).slice();
  const custom = Array.isArray(customExercises[group]) ? customExercises[group] : [];
  for (const name of custom) {
    if (!base.includes(name)) {
      base.push(name);
    }
  }
  return base;
}

/** Case-insensitive "contains" filter on the trimmed search query. */
export function filterItems(items: readonly string[], query: string): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return items.slice();
  return items.filter((n) => n.toLowerCase().includes(q));
}

/** Trim a custom name and limit it to 40 characters; return null if empty. */
export function cleanCustomName(raw: string): string | null {
  const cleaned = raw.trim().slice(0, 40);
  return cleaned.length > 0 ? cleaned : null;
}

export type AddCustomExerciseResult =
  | { ok: true; store: Store; name: string }
  | { ok: false; reason: string };

/**
 * Add a custom exercise/topic to `store.customExercises[group]`.
 * Enforces safe keys, non-empty trimmed names (<= 40 chars), no duplicates,
 * max 100 items per group, and max 50 groups.
 */
export function addCustomExercise(
  store: Store,
  group: string,
  rawName: string
): AddCustomExerciseResult {
  if (!isSafeKey(group) || !group.trim()) {
    return { ok: false, reason: 'Invalid group name.' };
  }

  const name = cleanCustomName(rawName);
  if (!name) {
    return { ok: false, reason: 'Please enter a name.' };
  }

  const hasGroup = Object.prototype.hasOwnProperty.call(store.customExercises, group);
  if (!hasGroup && Object.keys(store.customExercises).length >= 50) {
    return { ok: false, reason: 'Maximum of 50 custom groups reached.' };
  }

  const existing = Array.isArray(store.customExercises[group])
    ? store.customExercises[group]
    : [];

  if (existing.includes(name)) {
    return { ok: false, reason: 'That name already exists in this group.' };
  }

  if (existing.length >= 100) {
    return { ok: false, reason: 'Maximum of 100 custom items per group reached.' };
  }

  return {
    ok: true,
    name,
    store: {
      ...store,
      customExercises: {
        ...store.customExercises,
        [group]: [...existing, name],
      },
    },
  };
}

/** Return a new selection array with `name` toggled on or off. */
export function toggleName(selected: readonly string[], name: string): string[] {
  return selected.includes(name)
    ? selected.filter((n) => n !== name)
    : [...selected, name];
}

/** Format selected items as numbered uppercase receipt-slip lines (e.g. "01. BENCH PRESS"). */
export function slipLines(selected: readonly string[]): string[] {
  return selected.map((name, i) => `${pad2(i + 1)}. ${name.toUpperCase()}`);
}

/** Format the selection count label (e.g. "3 selected"). */
export function slipCount(selected: readonly string[]): string {
  return `${selected.length} selected`;
}

/** Format the slip tally (e.g. "03 ITEMS"). */
export function tally(selected: readonly string[]): string {
  return `${pad2(selected.length)} ITEMS`;
}
