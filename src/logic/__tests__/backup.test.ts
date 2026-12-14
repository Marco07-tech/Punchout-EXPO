import type { BackupFile, Habit, Store } from '../../types';
import {
  applyImport,
  backupFilename,
  buildExportJSON,
  exportFileName,
  hasPoisonKey,
  parseAndValidateImport,
  parseBackupText,
  validateImport,
} from '../backup';
import { MAX_HABITS, MAX_IMPORT_BYTES, MAX_LOG_DAYS } from '../store';

const makeHabit = (overrides: Partial<Habit> = {}): Habit => ({
  id: 'h1',
  name: 'Gym',
  icon: 'gym',
  category: 'Gym',
  type: 'gym',
  days: [0, 2, 4],
  reminder: '07:15',
  intervalNum: 1,
  intervalUnit: 'hours',
  windowFrom: '09:00',
  windowTo: '21:00',
  createdAt: '2026-11-09',
  alarm: false,
  ...overrides,
});

describe('backup & restore', () => {
  test('export then import round-trip gives identical store', () => {
    const store: Store = {
      habits: [makeHabit()],
      log: { '2026-11-09': { h1: { 'Bench Press': true } } },
      customExercises: { Chest: ['Bench Press'] },
    };
    const now = new Date(2026, 10, 9, 10, 30, 0);
    const exported = buildExportJSON(store, { sound: true, vibration: false }, now);

    expect(exportFileName(now)).toBe('punchout-backup-2026-11-09.json');
    expect(exported.app).toBe('punchout');
    expect(exported.version).toBe(1);
    expect(exported.settings).toEqual({ sound: true, vibration: false });

    const parsedResult = parseAndValidateImport(JSON.stringify(exported));
    expect(parsedResult.ok).toBe(true);
    if (!parsedResult.ok) return;

    const restored = applyImport(parsedResult.parsed, '2026-11-09');
    expect(restored).toEqual(store);
  });

  test('Hindi and emoji habit names round-trip intact', () => {
    const hindi = makeHabit({ id: 'h-hindi', name: 'नमस्ते योग', category: 'Custom', type: 'normal', icon: 'plus' });
    const emoji = makeHabit({ id: 'h-emoji', name: 'Gym 🏋️‍♂️' });
    const store: Store = { habits: [hindi, emoji], log: {}, customExercises: {} };
    const exported = buildExportJSON(store, { sound: true, vibration: true }, new Date(2026, 10, 9));
    const check = parseAndValidateImport(JSON.stringify(exported));
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    const restored = applyImport(check.parsed, '2026-11-09');
    expect(restored.habits[0].name).toBe('नमस्ते योग');
    expect(restored.habits[1].name).toBe('Gym 🏋️‍♂️');
  });

  test('rejects invalid JSON, wrong app/version, and malformed data', () => {
    expect(parseAndValidateImport('').ok).toBe(false);
    expect(parseAndValidateImport('not json').ok).toBe(false);
    expect(validateImport({ app: 'other', version: 1, data: { habits: [], log: {} } }).ok).toBe(false);
    expect(validateImport({ app: 'punchout', version: 2, data: { habits: [], log: {} } }).ok).toBe(false);
    expect(validateImport({ app: 'punchout', version: 1, data: { habits: 'nope', log: {} } }).ok).toBe(false);
    expect(validateImport({ app: 'punchout', version: 1, data: { habits: [], log: 'nope' } }).ok).toBe(false);
  });

  test('rejects files over 512 KB', () => {
    const huge = 'a'.repeat(MAX_IMPORT_BYTES + 1);
    const res = parseAndValidateImport(huge);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.msg).toContain('512 KB');
  });

  test('rejects poison keys (__proto__, constructor, prototype)', () => {
    const withProto = JSON.parse(
      '{"app":"punchout","version":1,"data":{"habits":[],"log":{},"__proto__":{"polluted":true}}}'
    );
    expect(hasPoisonKey(withProto)).toBe(true);
    expect(validateImport(withProto).ok).toBe(false);

    const withCtor = { app: 'punchout', version: 1, data: { habits: [], log: {}, customExercises: { constructor: ['x'] } } };
    expect(hasPoisonKey(withCtor)).toBe(true);
    expect(validateImport(withCtor).ok).toBe(false);
  });

  test('old data with exercises field restores cleanly and strips exercises', () => {
    const oldData = {
      app: 'punchout',
      version: 1,
      exportedAt: '2026-01-01T00:00:00.000Z',
      data: {
        habits: [
          {
            id: 'old1',
            name: 'Old Habit',
            icon: 'drop',
            type: 'normal',
            days: [0, 1, 2, 3, 4, 5, 6],
            reminder: '07:15',
            createdAt: '2026-11-09',
            exercises: ['run'],
          },
        ],
        log: {},
        customExercises: {},
      },
      settings: { sound: true, vibration: true },
    };
    const check = validateImport(oldData);
    expect(check.ok).toBe(true);
    const restored = applyImport(oldData as unknown as BackupFile, '2026-11-09');
    expect(restored.habits[0].name).toBe('Old Habit');
    expect('exercises' in restored.habits[0]).toBe(false);
  });

  test('backupFilename formats DateKey and Date as punchout-backup-YYYY-MM-DD.json', () => {
    expect(backupFilename('2026-11-09')).toBe('punchout-backup-2026-11-09.json');
    expect(backupFilename(new Date(2026, 10, 9))).toBe('punchout-backup-2026-11-09.json');
  });

  test('parseBackupText rejects empty, non-string, oversized, and invalid JSON', () => {
    expect(parseBackupText(null)).toEqual({ ok: false, msg: 'Backup is empty.' });
    expect(parseBackupText('   \n\t  ')).toEqual({ ok: false, msg: 'Backup is empty.' });
    expect(parseBackupText('a'.repeat(MAX_IMPORT_BYTES + 1))).toEqual({
      ok: false,
      msg: 'Backup is too large (max 512 KB).',
    });

    const badJson = parseBackupText('{bad');
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) {
      expect(badJson.msg.startsWith('Invalid JSON: ')).toBe(true);
    }
  });

  test('poison keys at depth and excessive nesting (> 20) are rejected', () => {
    const deepProto = {
      app: 'punchout',
      version: 1,
      data: {
        habits: [],
        log: { '2026-11-09': { h1: JSON.parse('{"prototype":true}') } },
      },
    };
    expect(hasPoisonKey(deepProto)).toBe(true);
    expect(validateImport(deepProto)).toEqual({
      ok: false,
      msg: 'Backup contains disallowed keys.',
    });

    let nested: Record<string, unknown> = { leaf: true };
    for (let i = 0; i < 22; i++) {
      nested = { child: nested };
    }
    expect(hasPoisonKey(nested)).toBe(true);
  });

  test.each<[string, unknown, string]>([
    ['not an object (array)', [], 'Backup file is not a JSON object.'],
    ['not an object (primitive)', 'hello', 'Backup file is not a JSON object.'],
    [
      'unknown root key',
      { app: 'punchout', version: 1, data: { habits: [], log: {} }, extra: 1 },
      'Backup contains unknown property: extra',
    ],
    [
      'wrong app',
      { app: 'other', version: 1, data: { habits: [], log: {} } },
      'Not a Punchout backup file.',
    ],
    [
      'unsupported version',
      { app: 'punchout', version: 2, data: { habits: [], log: {} } },
      'Unsupported backup version.',
    ],
    [
      'invalid exportedAt',
      { app: 'punchout', version: 1, exportedAt: 123, data: { habits: [], log: {} } },
      'Invalid backup timestamp.',
    ],
    [
      'missing data',
      { app: 'punchout', version: 1 },
      'Backup is missing the data section.',
    ],
    [
      'unknown data key',
      { app: 'punchout', version: 1, data: { habits: [], log: {}, extra: 1 } },
      'Backup data contains unknown property: extra',
    ],
    [
      'missing habits array',
      { app: 'punchout', version: 1, data: { habits: {}, log: {} } },
      'Backup is missing the habits list.',
    ],
    [
      'too many habits',
      {
        app: 'punchout',
        version: 1,
        data: {
          habits: Array.from({ length: MAX_HABITS + 1 }, (_, i) => ({
            name: `H${i}`,
            days: [0],
          })),
          log: {},
        },
      },
      'Backup exceeds maximum of 100 habits.',
    ],
    [
      'invalid habit entry',
      { app: 'punchout', version: 1, data: { habits: ['bad'], log: {} } },
      'Invalid habit entry at index 0.',
    ],
    [
      'unknown habit key',
      {
        app: 'punchout',
        version: 1,
        data: { habits: [{ name: 'Water', days: [0], nope: 1 }], log: {} },
      },
      'Unknown habit property: nope',
    ],
    [
      'invalid habit name',
      {
        app: 'punchout',
        version: 1,
        data: { habits: [{ name: '   ', days: [0] }], log: {} },
      },
      'Invalid habit name at index 0.',
    ],
    [
      'invalid habit category',
      {
        app: 'punchout',
        version: 1,
        data: { habits: [{ name: 'Water', category: 'Bad', days: [0] }], log: {} },
      },
      'Invalid habit category at index 0.',
    ],
    [
      'invalid habit type',
      {
        app: 'punchout',
        version: 1,
        data: { habits: [{ name: 'Water', type: 'weird', days: [0] }], log: {} },
      },
      'Invalid habit type at index 0.',
    ],
    [
      'invalid habit days',
      {
        app: 'punchout',
        version: 1,
        data: { habits: [{ name: 'Water', days: [7] }], log: {} },
      },
      'Invalid habit days at index 0.',
    ],
    [
      'invalid reminder time',
      {
        app: 'punchout',
        version: 1,
        data: { habits: [{ name: 'Water', days: [0], reminder: '25:00' }], log: {} },
      },
      'Invalid reminder time at index 0.',
    ],
    [
      'invalid windowFrom time',
      {
        app: 'punchout',
        version: 1,
        data: { habits: [{ name: 'Water', days: [0], windowFrom: '9:00' }], log: {} },
      },
      'Invalid window start time at index 0.',
    ],
    [
      'invalid windowTo time',
      {
        app: 'punchout',
        version: 1,
        data: { habits: [{ name: 'Water', days: [0], windowTo: '24:00' }], log: {} },
      },
      'Invalid window end time at index 0.',
    ],
    [
      'invalid intervalUnit',
      {
        app: 'punchout',
        version: 1,
        data: { habits: [{ name: 'Water', days: [0], intervalUnit: 'days' }], log: {} },
      },
      'Invalid interval unit at index 0.',
    ],
    [
      'invalid intervalNum (minutes < 15)',
      {
        app: 'punchout',
        version: 1,
        data: {
          habits: [{ name: 'Water', days: [0], intervalUnit: 'minutes', intervalNum: 10 }],
          log: {},
        },
      },
      'Invalid interval value at index 0.',
    ],
    [
      'invalid intervalNum (hours > 1440)',
      {
        app: 'punchout',
        version: 1,
        data: {
          habits: [{ name: 'Water', days: [0], intervalUnit: 'hours', intervalNum: 1441 }],
          log: {},
        },
      },
      'Invalid interval value at index 0.',
    ],
    [
      'invalid createdAt',
      {
        app: 'punchout',
        version: 1,
        data: { habits: [{ name: 'Water', days: [0], createdAt: '11/09/2026' }], log: {} },
      },
      'Invalid createdAt date at index 0.',
    ],
    [
      'missing log',
      { app: 'punchout', version: 1, data: { habits: [], log: null } },
      'Backup is missing the log.',
    ],
    [
      'too many log days',
      {
        app: 'punchout',
        version: 1,
        data: {
          habits: [],
          log: Object.fromEntries(
            Array.from({ length: MAX_LOG_DAYS + 1 }, (_, i) => [`d${i}`, {}])
          ),
        },
      },
      'Backup exceeds maximum log history.',
    ],
    [
      'invalid customExercises',
      {
        app: 'punchout',
        version: 1,
        data: { habits: [], log: {}, customExercises: [] },
      },
      'Invalid customExercises section.',
    ],
    [
      'invalid settings section',
      {
        app: 'punchout',
        version: 1,
        data: { habits: [], log: {} },
        settings: 'bad',
      },
      'Invalid settings section.',
    ],
    [
      'invalid setting key/type',
      {
        app: 'punchout',
        version: 1,
        data: { habits: [], log: {} },
        settings: { sound: 'yes' },
      },
      'Invalid setting: sound',
    ],
  ])('validateImport rejects %s', (_label, input, expectedMsg) => {
    expect(validateImport(input)).toEqual({ ok: false, msg: expectedMsg });
  });

  test('hand-written fixture shaped like the original export imports correctly', () => {
    const fixtureText = JSON.stringify(
      {
        app: 'punchout',
        version: 1,
        exportedAt: '2026-11-09T12:00:00.000Z',
        data: {
          habits: [
            {
              id: 'hab1',
              name: 'Water',
              icon: 'drop',
              category: 'Water',
              type: 'normal',
              days: [0, 1, 2, 3, 4, 5, 6],
              reminder: '08:00',
              intervalNum: 2,
              intervalUnit: 'hours',
              windowFrom: '08:00',
              windowTo: '20:00',
              createdAt: '2026-10-01',
            },
          ],
          log: {
            '2026-11-08': { hab1: true },
          },
          customExercises: {
            Core: ['Plank'],
          },
        },
        settings: {
          sound: false,
          vibration: false,
        },
      },
      null,
      2
    );

    const parsed = parseBackupText(fixtureText);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const restored = applyImport(parsed.parsed, '2026-11-09');
    expect(restored.habits).toHaveLength(1);
    expect(restored.habits[0].name).toBe('Water');
    expect(restored.log).toEqual({ '2026-11-08': { hab1: true } });
    expect(restored.customExercises).toEqual({ Core: ['Plank'] });
  });
});
