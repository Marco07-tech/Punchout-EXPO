import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Store } from '../../types';
import { setTestSqliteDb, type SqliteDbLike } from '../sqliteStore';
import { commitStore, loadStore, STORE_KEY } from '../storage';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

function createInMemorySqliteDb(): SqliteDbLike & {
  meta: Map<string, string>;
  dailyLogs: Map<string, string>;
  runCalls: string[];
} {
  const meta = new Map<string, string>();
  const dailyLogs = new Map<string, string>();
  const runCalls: string[] = [];

  return {
    meta,
    dailyLogs,
    runCalls,
    async execAsync() {
      // No-op for in-memory test double
    },
    async getFirstAsync<T>(source: string, ...params: unknown[]): Promise<T | null> {
      if (source.includes('FROM meta')) {
        const val = meta.get(String(params[0]));
        return val !== undefined ? ({ value: val } as T) : null;
      }
      return null;
    },
    async getAllAsync<T>(source: string): Promise<T[]> {
      if (source.includes('FROM daily_logs')) {
        return [...dailyLogs.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([date_key, data_json]) => ({ date_key, data_json }) as T);
      }
      return [];
    },
    async runAsync(source: string, ...params: unknown[]): Promise<void> {
      runCalls.push(source);
      if (source.includes('INSERT OR REPLACE INTO meta')) {
        meta.set(String(params[0]), String(params[1]));
      } else if (source.includes('INSERT OR REPLACE INTO daily_logs')) {
        dailyLogs.set(String(params[0]), String(params[1]));
      } else if (source.includes('DELETE FROM daily_logs WHERE date_key')) {
        dailyLogs.delete(String(params[0]));
      } else if (source.includes('DELETE FROM daily_logs')) {
        dailyLogs.clear();
      }
    },
    async withExclusiveTransactionAsync(task: () => Promise<void>): Promise<void> {
      await task();
    },
  };
}

describe('sqliteStore migration and incremental writes', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    setTestSqliteDb(null);
  });

  afterEach(() => {
    setTestSqliteDb(null);
  });

  test('migrates legacy AsyncStorage store into SQLite daily_logs on first load', async () => {
    const legacy: Store = {
      habits: [
        {
          id: 'h1',
          name: 'Water',
          icon: 'drop',
          category: 'Water',
          type: 'normal',
          days: [0, 1, 2, 3, 4, 5, 6],
          reminder: '07:15',
          intervalNum: 1,
          intervalUnit: 'hours',
          windowFrom: '09:00',
          windowTo: '21:00',
          createdAt: '2026-11-08',
          alarm: false,
        },
      ],
      log: {
        '2026-11-08': { h1: true },
        '2026-11-09': { h1: false },
      },
      customExercises: {},
    };
    await AsyncStorage.setItem(STORE_KEY, JSON.stringify(legacy));

    const db = createInMemorySqliteDb();
    setTestSqliteDb(db);

    const loaded = await loadStore(new Date(2026, 10, 9));
    expect(loaded.habits).toHaveLength(1);
    expect(loaded.log['2026-11-08']).toEqual({ h1: true });
    expect(db.meta.get('migrated_v1')).toBe('1');
    expect(db.dailyLogs.size).toBe(2);
  });

  test('commitStore only writes the changed date_key row in SQLite', async () => {
    const db = createInMemorySqliteDb();
    setTestSqliteDb(db);

    const initial = await loadStore(new Date(2026, 10, 9));
    expect(initial.log).toEqual({});

    const seeded: Store = {
      ...initial,
      log: {
        '2026-11-08': { h1: true },
        '2026-11-09': { h1: true },
      },
    };

    const res1 = await commitStore(initial, () => seeded);
    expect(res1.ok).toBe(true);
    expect(db.dailyLogs.size).toBe(2);

    db.runCalls.length = 0;
    const res2 = await commitStore(res1.store, (s) => ({
      ...s,
      log: {
        ...s.log,
        '2026-11-09': { h1: false },
      },
    }));
    expect(res2.ok).toBe(true);
    expect(db.runCalls).toHaveLength(1);
    expect(db.runCalls[0]).toContain('INSERT OR REPLACE INTO daily_logs');
  });
});
