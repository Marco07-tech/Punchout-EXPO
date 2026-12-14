import AsyncStorage from '@react-native-async-storage/async-storage';

import type { SoundLevel } from '../feedback/feedback';
import type { ComicLevel } from '../logic/comic';
import { todayKey } from '../logic/dates';
import { emptyStore, sanitizeStore } from '../logic/store';
import type { ThemePreference } from '../theme/tokens';
import type { Settings, Store } from '../types';

export const STORE_KEY = 'habitStore.v1';
export const SETTINGS_KEY = 'habitSettings.v1';
export const THEME_KEY = 'habitTheme.v1';
export const NUDGES_KEY = 'habitNudges.v1';
export const SOUND_LEVEL_KEY = 'habitSoundLevel.v1';
export const COMIC_KEY = 'habitComic.v1';
export const MOTION_KEY = 'habitMotion.v1';
export const EXACT_ALARM_BANNER_KEY = 'habitExactAlarmBanner.v1';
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
 * Load the habit store from AsyncStorage.
 * Always sanitizes data and returns an empty store if missing or invalid.
 */
export async function loadStore(now: Date = new Date()): Promise<Store> {
  try {
    const raw = await AsyncStorage.getItem(STORE_KEY);
    if (!raw) return emptyStore();
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return emptyStore();
    }
    const migrated = migrateStoreData(parsed as Record<string, unknown>);
    return sanitizeStore(migrated, todayKey(now));
  } catch {
    return emptyStore();
  }
}

/** Save the habit store to AsyncStorage. Returns true on success, false on failure. */
export async function saveStore(store: Store): Promise<boolean> {
  try {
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

/** Load the sound level preference ('soft' | 'normal' | 'loud'). Falls back to 'soft'. */
export async function loadSoundLevel(): Promise<SoundLevel> {
  try {
    const raw = await AsyncStorage.getItem(SOUND_LEVEL_KEY);
    if (raw === 'soft' || raw === 'normal' || raw === 'loud') {
      return raw;
    }
    return 'soft';
  } catch {
    return 'soft';
  }
}

/** Save the sound level preference under its own key. Never throws. */
export async function saveSoundLevel(level: SoundLevel): Promise<boolean> {
  try {
    await AsyncStorage.setItem(SOUND_LEVEL_KEY, level);
    return true;
  } catch {
    return false;
  }
}

/** Load the comic effects level ('off' | 'light' | 'full'). Falls back to 'light'. */
export async function loadComicLevel(): Promise<ComicLevel> {
  try {
    const raw = await AsyncStorage.getItem(COMIC_KEY);
    if (!raw) return 'light';
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return 'light';
    }
    const level = (parsed as Record<string, unknown>).level;
    if (level === 'off' || level === 'light' || level === 'full') {
      return level;
    }
    return 'light';
  } catch {
    return 'light';
  }
}

/** Save the comic effects level under its own key as `{ level }`. Never throws. */
export async function saveComicLevel(level: ComicLevel): Promise<boolean> {
  try {
    await AsyncStorage.setItem(COMIC_KEY, JSON.stringify({ level }));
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
  const ok = await saveStore(next);
  if (!ok) {
    return { store: current, ok: false };
  }
  return { store: next, ok: true };
}
