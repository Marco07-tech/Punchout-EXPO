import AsyncStorage from '@react-native-async-storage/async-storage';

import { applyImport, buildExportJSON, parseAndValidateImport } from '../logic/backup';
import type { DateKey, Settings, Store } from '../types';
import { commitStore } from './storage';

export const PREV_SNAPSHOT_KEY = 'habitStore.v1.prev';

export type UndoRestoreResult =
  | { status: 'empty' }
  | { status: 'ok'; store: Store }
  | { status: 'error' };

/** Save a BackupFile snapshot of the current store and settings before a destructive action. */
export async function savePrevSnapshot(
  store: Store,
  settings: Settings,
  now: Date = new Date()
): Promise<boolean> {
  try {
    const payload = buildExportJSON(store, settings, now);
    await AsyncStorage.setItem(PREV_SNAPSHOT_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/** Load the raw JSON string of the previous snapshot, or null if absent. */
export async function loadPrevSnapshot(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(PREV_SNAPSHOT_KEY);
  } catch {
    return null;
  }
}

/** Remove the previous snapshot from AsyncStorage. */
export async function clearPrevSnapshot(): Promise<void> {
  try {
    await AsyncStorage.removeItem(PREV_SNAPSHOT_KEY);
  } catch {
    // ignore storage errors on cleanup
  }
}

/** Return true when a previous snapshot exists in AsyncStorage. */
export async function hasPrevSnapshot(): Promise<boolean> {
  const raw = await loadPrevSnapshot();
  return typeof raw === 'string' && raw.length > 0;
}

/**
 * Restore the saved previous snapshot through sanitizeStore + commitStore.
 * On success, clears the snapshot and returns `{ status: 'ok', store }`.
 * If no snapshot exists, returns `{ status: 'empty' }`.
 * On corruption or save failure, leaves both current data and the snapshot untouched.
 */
export async function undoLastRestore(
  currentStore: Store,
  fallbackCreatedAt: DateKey
): Promise<UndoRestoreResult> {
  const raw = await loadPrevSnapshot();
  if (!raw) return { status: 'empty' };

  const parsed = parseAndValidateImport(raw);
  if (!parsed.ok) {
    return { status: 'error' };
  }

  const restored = applyImport(parsed.parsed, fallbackCreatedAt);
  const saved = await commitStore(currentStore, () => restored);
  if (!saved.ok) {
    return { status: 'error' };
  }

  await clearPrevSnapshot();
  return { status: 'ok', store: saved.store };
}
