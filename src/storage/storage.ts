import AsyncStorage from '@react-native-async-storage/async-storage';

import { todayKey } from '../logic/dates';
import { emptyStore, sanitizeStore } from '../logic/store';
import type { ThemePreference } from '../theme/tokens';
import type { Settings, Store } from '../types';
import {
  getSqliteDb,
  isSqliteMigrated,
  loadStoreFromSqlite,
  markSqliteMigrated,
  saveStoreToSqlite,
} from './sqliteStore';

export const STORE_KEY = 'habitStore.v1';
export const SETTINGS_KEY = 'habitSettings.v1';
export const THEME_KEY = 'habitTheme.v1';
export const NUDGES_KEY = 'habitNudges.v1';
export const MOTION_KEY = 'habitMotion.v1';
export const TOUR_KEY = 'habitTour.v1';
export const EXACT_ALARM_BANNER_KEY = 'habitExactAlarmBanner.v1';
export const NUDGE_FREQUENCY_KEY = 'habitNudgeFrequency.v1';
export const NUDGE_TONE_KEY = 'habitNudgeTone.v1';
export const MUTED_NUDGES_DATE_KEY = 'habitMutedNudgesDate.v1';

export type NudgeFrequency = 'off' | 'light' | 'normal' | 'relentless';
export type NudgeTone = 'hinglish' | 'english';
export const CURRENT_SCHEMA_VERSION = 1;

const DEFAULT_SETTINGS: Settings = {
  sound: true,
  vibration: true,
};

/**
 * Upgrade-safe migration entry point for persisted store data.
 * Reads the stored version (defaulting to 1 for existing v1 stores) and applies
 * any future schema migrations without wiping user data. No-op for the current version.
 */
export function migrateStoreData(
  raw: Record<string, unknown>,
  fromVersion?: number
): Record<string, unknown> {
  const version =
    typeof fromVersion === 'number'
      ? fromVersion
      : typeof raw.schemaVersion === 'number'
        ? raw.schemaVersion
        : CURRENT_SCHEMA_VERSION;

  if (version >= CURRENT_SCHEMA_VERSION) {
    return raw;
  }

  // Future migrations (e.g. version < 2) go here in ascending order.
  return { ...raw };
}

/**
 * Load the habit store from SQLite (migrating from AsyncStorage on first run),
 * falling back to AsyncStorage on web or test environments without SQLite.
 */
export async function loadStore(now: Date = new Date()): Promise<Store> {
  const fallbackDate = todayKey(now);
  try {
    const db = await getSqliteDb();
    if (db) {
      const migrated = await isSqliteMigrated(db);
      if (!migrated) {
        const legacy = await loadLegacyAsyncStorageStore(fallbackDate);
        await saveStoreToSqlite(db, legacy);
        await markSqliteMigrated(db);
        return legacy;
      }
      return await loadStoreFromSqlite(db, fallbackDate);
    }
  } catch {
    // Fall back to AsyncStorage if SQLite read/migration fails unexpectedly.
  }

  return loadLegacyAsyncStorageStore(fallbackDate);
}

async function loadLegacyAsyncStorageStore(fallbackDate: string): Promise<Store> {
  try {
    const raw = await AsyncStorage.getItem(STORE_KEY);
    if (!raw) return emptyStore();
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return emptyStore();
    }
    const migrated = migrateStoreData(parsed as Record<string, unknown>);
    return sanitizeStore(migrated, fallbackDate);
  } catch {
    return emptyStore();
  }
}

/** Save the habit store to SQLite (or AsyncStorage fallback). Returns true on success. */
export async function saveStore(store: Store, prevStore?: Store): Promise<boolean> {
  try {
    const db = await getSqliteDb();
    if (db) {
      await saveStoreToSqlite(db, store, prevStore);
      return true;
    }
    await AsyncStorage.setItem(STORE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

/** Load sound and vibration settings from AsyncStorage, defaulting both to true. */
export async function loadSettings(): Promise<Settings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...DEFAULT_SETTINGS };
    }
    const obj = parsed as Record<string, unknown>;
    return {
      sound: obj.sound !== false,
      vibration: obj.vibration !== false,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** Save sound and vibration settings to AsyncStorage. */
export async function saveSettings(settings: Settings): Promise<boolean> {
  try {
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

/** Load the appearance preference ('system' | 'light' | 'dark'). Falls back to 'system'. */
export async function loadThemePreference(): Promise<ThemePreference> {
  try {
    const raw = await AsyncStorage.getItem(THEME_KEY);
    if (raw === 'system' || raw === 'light' || raw === 'dark') {
      return raw;
    }
    return 'system';
  } catch {
    return 'system';
  }
}

/** Save the appearance preference under its own key. Returns true on success, false on failure. */
export async function saveThemePreference(preference: ThemePreference): Promise<boolean> {
  try {
    await AsyncStorage.setItem(THEME_KEY, preference);
    return true;
  } catch {
    return false;
  }
}

/** Load whether random nudges are enabled (default true). Invalid or missing values fall back to true. */
export async function loadNudgesEnabled(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(NUDGES_KEY);
    if (!raw) return true;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return true;
    }
    const obj = parsed as Record<string, unknown>;
    return obj.enabled !== false;
  } catch {
    return true;
  }
}

/** Save the nudges toggle under its own key as `{ enabled: boolean }`. Never throws. */
export async function saveNudgesEnabled(enabled: boolean): Promise<boolean> {
  try {
    await AsyncStorage.setItem(NUDGES_KEY, JSON.stringify({ enabled }));
    return true;
  } catch {
    return false;
  }
}

/** Load the nudge frequency ('off' | 'light' | 'normal' | 'relentless'). Defaults to 'light' on fresh installs. */
export async function loadNudgeFrequency(): Promise<NudgeFrequency> {
  try {
    const raw = await AsyncStorage.getItem(NUDGE_FREQUENCY_KEY);
    if (raw === 'off' || raw === 'light' || raw === 'normal' || raw === 'relentless') {
      return raw;
    }
    const legacyRaw = await AsyncStorage.getItem(NUDGES_KEY);
    if (legacyRaw === null) {
      return 'light';
    }
    const legacyEnabled = await loadNudgesEnabled();
    return legacyEnabled ? 'normal' : 'off';
  } catch {
    return 'light';
  }
}

/** Save the nudge frequency and keep legacy nudges enabled key in sync. Never throws. */
export async function saveNudgeFrequency(frequency: NudgeFrequency): Promise<boolean> {
  try {
    await AsyncStorage.setItem(NUDGE_FREQUENCY_KEY, frequency);
    await saveNudgesEnabled(frequency !== 'off');
    return true;
  } catch {
    return false;
  }
}

/** Load the nudge copy tone ('hinglish' | 'english', defaults to 'hinglish'). */
export async function loadNudgeTone(): Promise<NudgeTone> {
  try {
    const raw = await AsyncStorage.getItem(NUDGE_TONE_KEY);
    return raw === 'english' || raw === 'hinglish' ? raw : 'hinglish';
  } catch {
    return 'hinglish';
  }
}

/** Save the nudge copy tone. Never throws. */
export async function saveNudgeTone(tone: NudgeTone): Promise<boolean> {
  try {
    await AsyncStorage.setItem(NUDGE_TONE_KEY, tone);
    return true;
  } catch {
    return false;
  }
}

/** Load the DateKey for which nudges were muted today (or null). */
export async function loadMutedNudgesDate(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(MUTED_NUDGES_DATE_KEY);
    return raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

/** Save the DateKey for which nudges are muted today. Never throws. */
export async function saveMutedNudgesDate(dateKey: string | null): Promise<boolean> {
  try {
    if (dateKey === null) {
      await AsyncStorage.removeItem(MUTED_NUDGES_DATE_KEY);
    } else {
      await AsyncStorage.setItem(MUTED_NUDGES_DATE_KEY, dateKey);
    }
    return true;
  } catch {
    return false;
  }
}

/** Load whether smooth motion is enabled (default true). Never throws. */
export async function loadMotionEnabled(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(MOTION_KEY);
    if (!raw) return true;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return true;
    }
    const obj = parsed as Record<string, unknown>;
    return obj.enabled !== false;
  } catch {
    return true;
  }
}

/** Save the motion toggle under its own key as `{ enabled: boolean }`. Never throws. */
export async function saveMotionEnabled(enabled: boolean): Promise<boolean> {
  try {
    await AsyncStorage.setItem(MOTION_KEY, JSON.stringify({ enabled }));
    return true;
  } catch {
    return false;
  }
}

/** Return true if the one-time exact-alarm banner has already been shown. */
export async function loadExactAlarmBannerShown(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(EXACT_ALARM_BANNER_KEY);
    return raw === '1';
  } catch {
    return false;
  }
}

/** Mark the one-time exact-alarm banner as shown so it never nags again. */
export async function saveExactAlarmBannerShown(): Promise<boolean> {
  try {
    await AsyncStorage.setItem(EXACT_ALARM_BANNER_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

/** Load whether the first-time guided tour has been completed (default false). */
export async function loadTourDone(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(TOUR_KEY)) === '1';
  } catch {
    return false;
  }
}

/** Mark the first-time guided tour as completed. Never throws. */
export async function saveTourDone(): Promise<boolean> {
  try {
    await AsyncStorage.setItem(TOUR_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

/**
 * Apply a pure mutator to `current` and persist it.
 * If saving fails, returns the original `current` store unchanged and `ok: false`.
 */
export async function commitStore(
  current: Store,
  mutator: (store: Store) => Store
): Promise<{ store: Store; ok: boolean }> {
  let next: Store;
  try {
    next = mutator(current);
  } catch {
    return { store: current, ok: false };
  }
  const ok = await saveStore(next, current);
  if (!ok) {
    return { store: current, ok: false };
  }
  return { store: next, ok: true };
}
