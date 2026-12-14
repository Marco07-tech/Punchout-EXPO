import { buildExportJSON, parseBackupText } from '../backup';
import {
  applyCategoryChange,
  applyHabitEdit,
  buildNewHabit,
  defaultFormValues,
  formFromHabit,
} from '../habitForm';
import { fixHabit, sanitizeStore } from '../store';

describe('per-habit alarm data model and backup', () => {
  test('fixHabit defaults missing alarm to false and forces false for interval categories', () => {
    const fixedNormal = fixHabit(
      { name: 'Code', category: 'Code', days: [0, 1], reminder: '09:00' },
      '2026-12-14'
    );
    expect(fixedNormal?.alarm).toBe(false);

    const fixedWater = fixHabit(
      { name: 'Water', category: 'Water', days: [0], alarm: true },
      '2026-12-14'
    );
    expect(fixedWater?.alarm).toBe(false);

    const fixedBreak = fixHabit(
      { name: 'Break', category: 'Break from screen', days: [0], alarm: true },
      '2026-12-14'
    );
    expect(fixedBreak?.alarm).toBe(false);

    const fixedGym = fixHabit(
      { name: 'Gym', category: 'Gym', days: [0], alarm: true },
      '2026-12-14'
    );
    expect(fixedGym?.alarm).toBe(true);
  });

  test('old backup without alarm imports cleanly with alarm=false', () => {
    const oldBackup = JSON.stringify({
      app: 'punchout',
      version: 1,
      exportedAt: '2026-12-01T00:00:00.000Z',
      data: {
        habits: [
          {
            id: 'h1',
            name: 'Code',
            icon: 'code',
            category: 'Code',
            days: [0, 1, 2],
            reminder: '09:00',
            createdAt: '2026-12-01',
          },
        ],
        log: {},
        customExercises: {},
      },
      settings: { sound: true, vibration: true },
    });

    const parsed = parseBackupText(oldBackup);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const store = sanitizeStore(parsed.parsed.data, '2026-12-14');
      expect(store.habits[0].alarm).toBe(false);
    }
  });

  test('non-boolean alarm in backup is rejected', () => {
    const badBackup = JSON.stringify({
      app: 'punchout',
      version: 1,
      exportedAt: '2026-12-01T00:00:00.000Z',
      data: {
        habits: [
          {
            id: 'h1',
            name: 'Code',
            category: 'Code',
            days: [0],
            reminder: '09:00',
            createdAt: '2026-12-01',
            alarm: 'yes',
          },
        ],
        log: {},
        customExercises: {},
      },
      settings: { sound: true, vibration: true },
    });

    const parsed = parseBackupText(badBackup);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.msg).toBe('Invalid alarm setting at index 0.');
    }
  });

  test('export then import round trip preserves alarm', () => {
    const h = buildNewHabit(
      { ...defaultFormValues(), name: 'Gym', category: 'Gym', days: [0, 2], alarm: true },
      '2026-12-14',
      () => 'gym1'
    );
    const json = JSON.stringify(
      buildExportJSON({ habits: [h], log: {}, customExercises: {} }, { sound: true, vibration: true }, new Date())
    );
    const parsed = parseBackupText(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const restored = sanitizeStore(parsed.parsed.data, '2026-12-14');
      expect(restored.habits[0].alarm).toBe(true);
    }
  });

  test('applyCategoryChange resets alarm to false for interval categories and applyHabitEdit preserves id, createdAt, and alarm', () => {
    const gym = buildNewHabit(
      { ...defaultFormValues(), name: 'Gym', category: 'Gym', days: [0], alarm: true },
      '2026-12-10',
      () => 'g1'
    );
    const form = formFromHabit(gym);
    expect(form.alarm).toBe(true);

    const switchedToWater = applyCategoryChange(form, 'Water', 'Gym');
    expect(switchedToWater.values.alarm).toBe(false);

    const edited = applyHabitEdit(gym, { ...form, name: 'Morning Gym', alarm: true });
    expect(edited.id).toBe('g1');
    expect(edited.createdAt).toBe('2026-12-10');
    expect(edited.alarm).toBe(true);
  });
});
