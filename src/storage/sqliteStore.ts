import { emptyStore, sanitizeStore } from '../logic/store';
import type { DateKey, Store } from '../types';

export interface SqliteMetaRow {
  value: string;
}

export interface SqliteDailyLogRow {
  date_key: string;
  data_json: string;
}

export interface SqliteDbLike {
  execAsync: (source: string) => Promise<void>;
  getFirstAsync: <T>(source: string, ...params: unknown[]) => Promise<T | null>;
  getAllAsync: <T>(source: string, ...params: unknown[]) => Promise<T[]>;
  runAsync: (source: string, ...params: unknown[]) => Promise<unknown>;
  withExclusiveTransactionAsync: (task: () => Promise<void>) => Promise<void>;
}

const DB_NAME = 'punchout.db';
const META_HABITS = 'habits';
const META_CUSTOM_EXERCISES = 'customExercises';
const META_MIGRATED_V1 = 'migrated_v1';

let dbPromise: Promise<SqliteDbLike | null> | null = null;
let testDbOverride: SqliteDbLike | null = null;

/** Inject an in-memory SQLite implementation for unit tests (pass null to reset). */
export function setTestSqliteDb(db: SqliteDbLike | null): void {
  testDbOverride = db;
  dbPromise = null;
}

async function initSchema(db: SqliteDbLike): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS daily_logs (
      date_key TEXT PRIMARY KEY NOT NULL,
      data_json TEXT NOT NULL
    );
  `);
}

/** Return the initialized SQLite database, or null on web / environments without native SQLite. */
export async function getSqliteDb(): Promise<SqliteDbLike | null> {
  if (testDbOverride) {
    await initSchema(testDbOverride);
    return testDbOverride;
  }
  if (process.env.NODE_ENV === 'test') {
    return null;
  }
  if (!dbPromise) {
    dbPromise = (async () => {
      try {
        // Dynamic require keeps Node/Jest environments free of native module load errors.
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const rn = require('react-native') as { Platform?: { OS?: string } };
        if (rn?.Platform?.OS === 'web') {
          return null;
        }
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const sqlite = require('expo-sqlite') as {
          openDatabaseAsync: (name: string) => Promise<SqliteDbLike>;
        };
        if (typeof sqlite?.openDatabaseAsync !== 'function') {
          return null;
        }
        const db = await sqlite.openDatabaseAsync(DB_NAME);
        await initSchema(db);
        return db;
      } catch {
        return null;
      }
    })();
  }
  return dbPromise;
}

export async function isSqliteMigrated(db: SqliteDbLike): Promise<boolean> {
  const row = await db.getFirstAsync<SqliteMetaRow>(
    'SELECT value FROM meta WHERE key = ?',
    META_MIGRATED_V1
  );
  return row?.value === '1';
}

export async function markSqliteMigrated(db: SqliteDbLike): Promise<void> {
  await db.runAsync(
    'INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)',
    META_MIGRATED_V1,
    '1'
  );
}

/** Load and sanitize the full Store from SQLite (`meta` + `daily_logs`). */
export async function loadStoreFromSqlite(
  db: SqliteDbLike,
  fallbackCreatedAt: DateKey
): Promise<Store> {
  const [habitsRow, customRow, logRows] = await Promise.all([
    db.getFirstAsync<SqliteMetaRow>('SELECT value FROM meta WHERE key = ?', META_HABITS),
    db.getFirstAsync<SqliteMetaRow>('SELECT value FROM meta WHERE key = ?', META_CUSTOM_EXERCISES),
    db.getAllAsync<SqliteDailyLogRow>('SELECT date_key, data_json FROM daily_logs ORDER BY date_key ASC'),
  ]);

  let habits: unknown = [];
  let customExercises: unknown = {};
  const log: Record<string, unknown> = {};

  if (habitsRow?.value) {
    habits = JSON.parse(habitsRow.value);
  }
  if (customRow?.value) {
    customExercises = JSON.parse(customRow.value);
  }
  for (const row of logRows) {
    try {
      log[row.date_key] = JSON.parse(row.data_json);
    } catch {
      // Skip malformed day rows rather than wiping valid days.
    }
  }

  return sanitizeStore({ habits, log, customExercises }, fallbackCreatedAt);
}

/**
 * Persist `store` to SQLite. When `prevStore` is provided, only changed/deleted
 * `daily_logs` rows and changed `meta` keys are written.
 */
export async function saveStoreToSqlite(
  db: SqliteDbLike,
  store: Store,
  prevStore?: Store
): Promise<void> {
  await db.withExclusiveTransactionAsync(async () => {
    if (!prevStore || prevStore.habits !== store.habits) {
      await db.runAsync(
        'INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)',
        META_HABITS,
        JSON.stringify(store.habits)
      );
    }

    if (!prevStore || prevStore.customExercises !== store.customExercises) {
      await db.runAsync(
        'INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)',
        META_CUSTOM_EXERCISES,
        JSON.stringify(store.customExercises)
      );
    }

    if (!prevStore) {
      await db.runAsync('DELETE FROM daily_logs');
      for (const [dateKey, dayVal] of Object.entries(store.log)) {
        await db.runAsync(
          'INSERT OR REPLACE INTO daily_logs (date_key, data_json) VALUES (?, ?)',
          dateKey,
          JSON.stringify(dayVal)
        );
      }
      return;
    }

    if (prevStore.log !== store.log) {
      for (const dateKey of Object.keys(prevStore.log)) {
        if (!(dateKey in store.log)) {
          await db.runAsync('DELETE FROM daily_logs WHERE date_key = ?', dateKey);
        }
      }
      for (const [dateKey, dayVal] of Object.entries(store.log)) {
        if (prevStore.log[dateKey] !== dayVal) {
          await db.runAsync(
            'INSERT OR REPLACE INTO daily_logs (date_key, data_json) VALUES (?, ?)',
            dateKey,
            JSON.stringify(dayVal)
          );
        }
      }
    }
  });
}

export function emptySqliteFallback(): Store {
  return emptyStore();
}
