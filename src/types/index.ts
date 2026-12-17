/**
 * Shared TypeScript types for Punchout.
 */

export const CATEGORIES = [
  'Water',
  'Gym',
  'Study',
  'Code',
  'Break from screen',
  'No social media',
  'Custom',
] as const;

export type HabitCategory = (typeof CATEGORIES)[number];

export type HabitType = 'gym' | 'items' | 'normal';

export type IntervalUnit = 'hours' | 'minutes';

/** A local date string in "YYYY-MM-DD" format. */
export type DateKey = string;

export interface Habit {
  id: string;
  name: string;
  icon: string;
  category: HabitCategory;
  type: HabitType;
  /** Scheduled weekdays: 0 = Monday ... 6 = Sunday. */
  days: number[];
  /** Reminder time in "HH:MM" format (default "07:15"). */
  reminder: string;
  intervalNum: number;
  intervalUnit: IntervalUnit;
  /** Interval reminder window start in "HH:MM" (default "09:00"). */
  windowFrom: string;
  /** Interval reminder window end in "HH:MM" (default "21:00"). */
  windowTo: string;
  /** Local date when the habit was created ("YYYY-MM-DD"). */
  createdAt: DateKey;
  /** Optional per-habit 4-second alarm (always false for interval categories). */
  alarm?: boolean;
  /** When true, the habit is paused/archived (hidden from Today & reminders, history preserved). */
  archived?: boolean;
  /** Optional daily numeric target (>= 2) for counter habits (e.g. 8 glasses). */
  targetCount?: number;
  /** Optional flexible weekly target (1..7 completions per Mon-Sun week). */
  weeklyGoal?: number;
}

/** Exercise or topic completion map for a single gym/study habit on one day. */
export type DayItemsEntry = Record<string, boolean>;

/** Per-habit notes map for a single day. */
export type DayNotesEntry = Record<string, string>;

/** Completion value for one habit on one day. */
export type DayHabitValue = boolean | number | DayItemsEntry | DayNotesEntry;

/** Completion log keyed by "YYYY-MM-DD", then habitId. */
export type Log = Record<DateKey, Record<string, DayHabitValue>>;

export interface Store {
  habits: Habit[];
  log: Log;
  customExercises: Record<string, string[]>;
}

export interface Settings {
  sound: boolean;
  vibration: boolean;
}

export interface BackupFile {
  app: 'punchout';
  version: 1;
  exportedAt: string;
  data: Store;
  settings: Settings;
}
