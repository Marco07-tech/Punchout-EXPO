import {
  CATEGORIES,
  type BackupFile,
  type DateKey,
  type Settings,
  type Store,
} from '../types';
import { isDateKey, todayKey } from './dates';
import {
  isValidTime,
  MAX_HABITS,
  MAX_IMPORT_BYTES,
  MAX_LOG_DAYS,
  POISON_KEYS,
  sanitizeStore,
} from './store';

const ALLOWED_ROOT_KEYS = new Set(['app', 'version', 'exportedAt', 'data', 'settings']);
const ALLOWED_DATA_KEYS = new Set(['habits', 'log', 'customExercises']);
const ALLOWED_HABIT_KEYS = new Set([
  'id',
  'name',
  'icon',
  'category',
  'type',
  'days',
  'reminder',
  'intervalNum',
  'intervalUnit',
  'windowFrom',
  'windowTo',
  'createdAt',
  'exercises',
  'alarm',
]);
const ALLOWED_SETTINGS_KEYS = new Set(['sound', 'vibration']);

export type ImportValidationResult = { ok: true } | { ok: false; msg: string };
export type ParseImportResult =
  | { ok: true; parsed: BackupFile }
  | { ok: false; msg: string };

/** Build the export filename: "punchout-backup-YYYY-MM-DD.json". */
export function backupFilename(today: DateKey | Date): string {
  const key = typeof today === 'string' ? today : todayKey(today);
  return `punchout-backup-${key}.json`;
}

/** Alias kept for existing callers. */
export function exportFileName(now: Date): string {
  return backupFilename(now);
}

/** Build a BackupFile object matching the original web app's export schema. */
export function buildExportJSON(store: Store, settings: Settings, now: Date): BackupFile {
  return {
    app: 'punchout',
    version: 1,
    exportedAt: now.toISOString(),
    data: {
      habits: store.habits,
      log: store.log,
      customExercises: store.customExercises,
    },
    settings: {
      sound: settings.sound,
      vibration: settings.vibration,
    },
  };
}

/** Recursively detect prototype-pollution keys or excessive nesting (> 20 levels). */
export function hasPoisonKey(val: unknown, depth = 0): boolean {
  if (depth > 20) return true;
  if (!val || typeof val !== 'object') return false;
  if (Array.isArray(val)) return val.some((v) => hasPoisonKey(v, depth + 1));

  const names = Object.getOwnPropertyNames(val);
  const record = val as Record<string, unknown>;
  for (const k of names) {
    if (POISON_KEYS.has(k)) return true;
    if (hasPoisonKey(record[k], depth + 1)) return true;
  }
  return false;
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

/** Strictly validate a parsed backup object before applying it. */
export function validateImport(parsed: unknown): ImportValidationResult {
  if (!isPlainObject(parsed)) {
    return { ok: false, msg: 'Backup file is not a JSON object.' };
  }
  if (hasPoisonKey(parsed)) {
    return { ok: false, msg: 'Backup contains disallowed keys.' };
  }
  for (const k of Object.keys(parsed)) {
    if (!ALLOWED_ROOT_KEYS.has(k)) {
      return { ok: false, msg: `Backup contains unknown property: ${k}` };
    }
  }
  if (parsed.app !== 'punchout') {
    return { ok: false, msg: 'Not a Punchout backup file.' };
  }
  if (parsed.version !== 1) {
    return { ok: false, msg: 'Unsupported backup version.' };
  }
  if (
    parsed.exportedAt !== undefined &&
    (typeof parsed.exportedAt !== 'string' || parsed.exportedAt.length > 64)
  ) {
    return { ok: false, msg: 'Invalid backup timestamp.' };
  }
  if (!isPlainObject(parsed.data)) {
    return { ok: false, msg: 'Backup is missing the data section.' };
  }
  for (const k of Object.keys(parsed.data)) {
    if (!ALLOWED_DATA_KEYS.has(k)) {
      return { ok: false, msg: `Backup data contains unknown property: ${k}` };
    }
  }
  if (!Array.isArray(parsed.data.habits)) {
    return { ok: false, msg: 'Backup is missing the habits list.' };
  }
  if (parsed.data.habits.length > MAX_HABITS) {
    return { ok: false, msg: 'Backup exceeds maximum of 100 habits.' };
  }

  for (let i = 0; i < parsed.data.habits.length; i++) {
    const h = parsed.data.habits[i];
    if (!isPlainObject(h)) {
      return { ok: false, msg: `Invalid habit entry at index ${i}.` };
    }
    for (const k of Object.keys(h)) {
      if (!ALLOWED_HABIT_KEYS.has(k)) {
        return { ok: false, msg: `Unknown habit property: ${k}` };
      }
    }
    if (typeof h.name !== 'string' || !h.name.trim() || h.name.trim().length > 100) {
      return { ok: false, msg: `Invalid habit name at index ${i}.` };
    }
    if (
      h.category !== undefined &&
      (typeof h.category !== 'string' || !(CATEGORIES as readonly string[]).includes(h.category))
    ) {
      return { ok: false, msg: `Invalid habit category at index ${i}.` };
    }
    if (h.type !== undefined && h.type !== 'normal' && h.type !== 'gym' && h.type !== 'items') {
      return { ok: false, msg: `Invalid habit type at index ${i}.` };
    }
    if (
      !Array.isArray(h.days) ||
      h.days.length > 7 ||
      h.days.some((d) => !Number.isInteger(d) || (d as number) < 0 || (d as number) > 6)
    ) {
      return { ok: false, msg: `Invalid habit days at index ${i}.` };
    }
    if (h.reminder !== undefined && !isValidTime(h.reminder)) {
      return { ok: false, msg: `Invalid reminder time at index ${i}.` };
    }
    if (h.windowFrom !== undefined && !isValidTime(h.windowFrom)) {
      return { ok: false, msg: `Invalid window start time at index ${i}.` };
    }
    if (h.windowTo !== undefined && !isValidTime(h.windowTo)) {
      return { ok: false, msg: `Invalid window end time at index ${i}.` };
    }
    if (h.intervalUnit !== undefined && h.intervalUnit !== 'minutes' && h.intervalUnit !== 'hours') {
      return { ok: false, msg: `Invalid interval unit at index ${i}.` };
    }
    if (h.alarm !== undefined && typeof h.alarm !== 'boolean') {
      return { ok: false, msg: `Invalid alarm setting at index ${i}.` };
    }
    if (h.intervalNum !== undefined) {
      const minV = h.intervalUnit === 'minutes' ? 15 : 1;
      if (
        typeof h.intervalNum !== 'number' ||
        !Number.isFinite(h.intervalNum) ||
        h.intervalNum < minV ||
        h.intervalNum > 1440
      ) {
        return { ok: false, msg: `Invalid interval value at index ${i}.` };
      }
    }
    if (h.createdAt !== undefined && !isDateKey(h.createdAt)) {
      return { ok: false, msg: `Invalid createdAt date at index ${i}.` };
    }
  }

  if (!isPlainObject(parsed.data.log)) {
    return { ok: false, msg: 'Backup is missing the log.' };
  }
  if (Object.keys(parsed.data.log).length > MAX_LOG_DAYS) {
    return { ok: false, msg: 'Backup exceeds maximum log history.' };
  }
  if (parsed.data.customExercises !== undefined && !isPlainObject(parsed.data.customExercises)) {
    return { ok: false, msg: 'Invalid customExercises section.' };
  }
  if (parsed.settings !== undefined) {
    if (!isPlainObject(parsed.settings)) {
      return { ok: false, msg: 'Invalid settings section.' };
    }
    for (const k of Object.keys(parsed.settings)) {
      if (!ALLOWED_SETTINGS_KEYS.has(k) || typeof parsed.settings[k] !== 'boolean') {
        return { ok: false, msg: `Invalid setting: ${k}` };
      }
    }
  }

  return { ok: true };
}

/** Check size limit (512 KB), parse JSON, and validate a raw backup string. */
export function parseBackupText(text: unknown): ParseImportResult {
  if (typeof text !== 'string' || !text.trim()) {
    return { ok: false, msg: 'Backup is empty.' };
  }
  if (text.length > MAX_IMPORT_BYTES) {
    return { ok: false, msg: 'Backup is too large (max 512 KB).' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, msg: `Invalid JSON: ${message}` };
  }
  const check = validateImport(parsed);
  if (!check.ok) return check;
  return { ok: true, parsed: parsed as BackupFile };
}

/** Alias kept for existing callers. */
export const parseAndValidateImport = parseBackupText;

/** Sanitize and return the Store from a validated BackupFile. */
export function applyImport(
  parsed: BackupFile,
  fallbackCreatedAt: DateKey,
  generateId?: () => string
): Store {
  return sanitizeStore(parsed.data, fallbackCreatedAt, generateId);
}
