import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  HABIT_MESSAGES,
  NUDGE_MESSAGES,
  messageFor,
} from '../../notifications/messages';
import {
  NUDGES_KEY,
  loadNudgesEnabled,
  saveNudgesEnabled,
} from '../../storage/storage';
import { CATEGORIES, type Habit, type Store } from '../../types';
import {
  COLLISION_MINUTES,
  NUDGE_CAP,
  NUDGE_HORIZON_HOURS,
  NUDGE_MAX_GAP_MIN,
  NUDGE_MIN_GAP_MIN,
  NUDGE_WINDOW_FROM,
  NUDGE_WINDOW_TO,
  TOTAL_NOTIFICATION_CAP,
  nudgeMessageFor,
  nudgeTimesFor,
  planAll,
  planNudges,
} from '../nudges';
import { HABIT_REMINDER_CAP } from '../reminderPlan';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

const makeHabit = (overrides: Partial<Habit> = {}): Habit => ({
  id: 'h1',
  name: 'Water',
  icon: 'drop',
  category: 'Water',
  type: 'normal',
  days: [0, 1, 2, 3, 4, 5, 6],
  reminder: '09:00',
  intervalNum: 1,
  intervalUnit: 'hours',
  windowFrom: '09:00',
  windowTo: '21:00',
  createdAt: '2026-11-09',
  ...overrides,
});

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

describe('notification messages', () => {
  test('every category has at least 3 variants with no empty or duplicate texts', () => {
    for (const cat of CATEGORIES) {
      const list = HABIT_MESSAGES[cat];
      expect(list.length).toBeGreaterThanOrEqual(3);
      for (const msg of list) {
        expect(msg.trim().length).toBeGreaterThan(0);
        expect(msg.replace(/\{name\}/g, 'My Habit').length).toBeLessThanOrEqual(100);
      }
      expect(new Set(list).size).toBe(list.length);
    }

    expect(NUDGE_MESSAGES.length).toBeGreaterThanOrEqual(3);
    for (const msg of NUDGE_MESSAGES) {
      expect(msg.trim().length).toBeGreaterThan(0);
      expect(msg.length).toBeLessThanOrEqual(100);
    }
    expect(new Set(NUDGE_MESSAGES).size).toBe(NUDGE_MESSAGES.length);
  });

  test('verbatim first lines are present', () => {
    expect(HABIT_MESSAGES.Water[0]).toBe('Pani pelo');
    expect(HABIT_MESSAGES['Break from screen'][0]).toBe('Phone rakh');
    expect(HABIT_MESSAGES.Gym[0]).toBe('Gym jaa kamjor');
    expect(HABIT_MESSAGES.Study[0]).toBe('Padhle beta, phone chalane se ghar nahi chalega');
    expect(HABIT_MESSAGES['No social media'][0]).toBe('Phir khol liya Instagram? Band kar.');
    expect(HABIT_MESSAGES.Code[0]).toBe('Aaj ka commit kahan hai?');
  });

  test('messageFor is stable across repeated calls and differs for consecutive slots', () => {
    const habit = makeHabit({ id: 'w1', category: 'Water', name: 'Water' });
    const first = messageFor(habit, '2026-11-09', 0);
    const second = messageFor(habit, '2026-11-09', 0);
    expect(first).toBe(second);

    const slot1 = messageFor(habit, '2026-11-09', 1);
    const slot2 = messageFor(habit, '2026-11-09', 2);
    expect(slot1).not.toBe(first);
    expect(slot2).not.toBe(slot1);
  });

  test('replaces {name} for Custom habits and unknown categories', () => {
    const custom = makeHabit({ id: 'c1', category: 'Custom', name: 'Meditate' });
    const msg = messageFor(custom, '2026-11-09', 0);
    expect(msg).toContain('Meditate');
    expect(msg).not.toContain('{name}');

    const unknown = { id: 'u1', category: 'Unknown' as Habit['category'], name: 'Stretch' };
    const uMsg = messageFor(unknown, '2026-11-09', 1);
    expect(uMsg).toContain('Stretch');
    expect(uMsg).not.toContain('{name}');
  });
});

describe('nudges', () => {
  test('nudgeTimesFor is deterministic, inside 10:00-22:00, with 40-60 min gaps', () => {
    const a = nudgeTimesFor('2026-11-09');
    const b = nudgeTimesFor('2026-11-09');
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(0);

    const startMin = toMinutes(NUDGE_WINDOW_FROM);
    const endMin = toMinutes(NUDGE_WINDOW_TO);

    for (let i = 0; i < a.length; i++) {
      const m = toMinutes(a[i]);
      expect(m).toBeGreaterThanOrEqual(startMin);
      expect(m).toBeLessThanOrEqual(endMin);
      if (i > 0) {
        const gap = m - toMinutes(a[i - 1]);
        expect(gap).toBeGreaterThanOrEqual(NUDGE_MIN_GAP_MIN);
        expect(gap).toBeLessThanOrEqual(NUDGE_MAX_GAP_MIN);
      }
    }
  });

  test('nudgeMessageFor does not repeat within a day until list is exhausted', () => {
    const picked = Array.from({ length: NUDGE_MESSAGES.length }, (_, i) =>
      nudgeMessageFor('2026-11-09', i)
    );
    expect(new Set(picked).size).toBe(NUDGE_MESSAGES.length);
  });

  test('returns [] when disabled or when store has no habits', () => {
    const empty: Store = { habits: [], log: {}, customExercises: {} };
    const store: Store = {
      habits: [makeHabit({ category: 'Code', reminder: '07:00' })],
      log: {},
      customExercises: {},
    };
    const now = new Date(2026, 10, 9, 9, 0, 0);

    expect(planNudges(empty, now, true)).toEqual([]);
    expect(planNudges(store, now, false)).toEqual([]);
  });

  test('is deterministic, within 24h, and excludes past slots', () => {
    const store: Store = {
      habits: [makeHabit({ category: 'Code', reminder: '07:00' })],
      log: {},
      customExercises: {},
    };
    const now = new Date(2026, 10, 9, 14, 0, 0);
    const first = planNudges(store, now, true);
    const second = planNudges(store, now, true);

    expect(first).toEqual(second);
    expect(first.length).toBeGreaterThan(0);
    expect(first.length).toBeLessThanOrEqual(NUDGE_CAP);

    const minMs = now.getTime() + 30_000;
    const maxMs = now.getTime() + NUDGE_HORIZON_HOURS * 3600_000;
    for (const item of first) {
      expect(item.kind).toBe('nudge');
      expect(item.title.length).toBeGreaterThan(0);
      expect(item.habitId).toBe('h1');
      expect(item.fireAt.getTime()).toBeGreaterThan(minMs);
      expect(item.fireAt.getTime()).toBeLessThanOrEqual(maxMs);
    }
  });

  test('skips remaining nudges today when all scheduled habits today are done', () => {
    const habit = makeHabit({ id: 'c1', category: 'Code', reminder: '08:00' });
    const store: Store = {
      habits: [habit],
      log: { '2026-11-09': { c1: true } },
      customExercises: {},
    };
    const now = new Date(2026, 10, 9, 11, 0, 0);
    const nudges = planNudges(store, now, true);

    expect(nudges.length).toBeGreaterThan(0);
    for (const n of nudges) {
      expect(n.id.startsWith('nudge-2026-11-10-')).toBe(true);
    }
  });

  test('drops nudges within 5 minutes of a habit reminder', () => {
    const timesToday = nudgeTimesFor('2026-11-09');
    const targetTime = timesToday[0];
    const habit = makeHabit({
      id: 'c1',
      category: 'Code',
      reminder: targetTime,
    });
    const store: Store = { habits: [habit], log: {}, customExercises: {} };
    const now = new Date(2026, 10, 9, 8, 0, 0);

    const nudges = planNudges(store, now, true);
    expect(nudges.some((n) => n.id === `nudge-2026-11-09-${targetTime}`)).toBe(false);

    const targetMs = new Date(
      2026,
      10,
      9,
      Number(targetTime.slice(0, 2)),
      Number(targetTime.slice(3, 5))
    ).getTime();
    for (const n of nudges) {
      expect(Math.abs(n.fireAt.getTime() - targetMs)).toBeGreaterThan(
        COLLISION_MINUTES * 60_000
      );
    }
  });

  test('planAll enforces 44 habit cap, 16 nudge cap, and 60 total cap', () => {
    const water = makeHabit({
      id: 'w1',
      name: 'Water',
      category: 'Water',
      windowFrom: '08:00',
      windowTo: '22:00',
      intervalNum: 15,
      intervalUnit: 'minutes',
    });
    const store: Store = { habits: [water], log: {}, customExercises: {} };
    const now = new Date(2026, 10, 9, 7, 0, 0);

    const all = planAll(store, now, true);
    const habitCount = all.filter((i) => i.kind === 'habit').length;
    const nudgeCount = all.filter((i) => i.kind === 'nudge').length;

    expect(habitCount).toBeLessThanOrEqual(HABIT_REMINDER_CAP);
    expect(nudgeCount).toBeLessThanOrEqual(NUDGE_CAP);
    expect(all.length).toBeLessThanOrEqual(TOTAL_NOTIFICATION_CAP);
  });

  test('light and normal frequencies spread nudges across multiple days and respect mutedDate', () => {
    const store: Store = {
      habits: [makeHabit({ category: 'Code', reminder: '07:00' })],
      log: {},
      customExercises: {},
    };
    const now = new Date(2026, 10, 9, 8, 0, 0);

    const light = planNudges(store, now, { frequency: 'light' });
    const lightDays = new Set(light.map((n) => n.id.slice(6, 16)));
    expect(lightDays.size).toBeGreaterThanOrEqual(4);
    expect(light.length).toBeLessThanOrEqual(12);

    const normal = planNudges(store, now, { frequency: 'normal' });
    const normalDays = new Set(normal.map((n) => n.id.slice(6, 16)));
    expect(normalDays.size).toBeGreaterThanOrEqual(3);
    expect(normal.length).toBeLessThanOrEqual(NUDGE_CAP);

    const mutedToday = planNudges(store, now, {
      frequency: 'normal',
      mutedDate: '2026-11-09',
    });
    expect(mutedToday.some((n) => n.id.startsWith('nudge-2026-11-09-'))).toBe(false);
    expect(mutedToday.length).toBeGreaterThan(0);
  });
});

describe('nudges toggle storage', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.restoreAllMocks();
  });

  test('defaults to true when missing and round-trips { enabled } under habitNudges.v1', async () => {
    expect(NUDGES_KEY).toBe('habitNudges.v1');
    expect(await loadNudgesEnabled()).toBe(true);

    expect(await saveNudgesEnabled(false)).toBe(true);
    expect(await AsyncStorage.getItem(NUDGES_KEY)).toBe(JSON.stringify({ enabled: false }));
    expect(await loadNudgesEnabled()).toBe(false);

    expect(await saveNudgesEnabled(true)).toBe(true);
    expect(await loadNudgesEnabled()).toBe(true);
  });

  test('invalid stored value falls back to true', async () => {
    await AsyncStorage.setItem(NUDGES_KEY, 'not-json');
    expect(await loadNudgesEnabled()).toBe(true);

    await AsyncStorage.setItem(NUDGES_KEY, '[]');
    expect(await loadNudgesEnabled()).toBe(true);

    await AsyncStorage.setItem(NUDGES_KEY, '{"enabled":"no"}');
    expect(await loadNudgesEnabled()).toBe(true);
  });

  test('failing storage does not throw', async () => {
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('read err'));
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('write err'));
    await expect(loadNudgesEnabled()).resolves.toBe(true);
    await expect(saveNudgesEnabled(false)).resolves.toBe(false);
  });
});

describe('habit-targeted Duolingo-style nudges', () => {
  test('targets only pending habits today and skips already-completed ones', () => {
    const h1 = makeHabit({ id: 'h1', name: 'Code', category: 'Code', reminder: '07:00' });
    const h2 = makeHabit({ id: 'h2', name: 'Gym', category: 'Gym', type: 'gym', reminder: '07:30' });
    const store: Store = {
      habits: [h1, h2],
      log: { '2026-11-09': { h1: true } },
      customExercises: {},
    };
    const now = new Date(2026, 10, 9, 10, 0, 0);
    const nudges = planNudges(store, now, { frequency: 'relentless', tone: 'english' });
    const todayNudges = nudges.filter((n) => n.id.startsWith('nudge-2026-11-09-'));

    expect(todayNudges.length).toBeGreaterThan(0);
    for (const n of todayNudges) {
      expect(n.habitId).toBe('h2');
    }
  });

  test('applies 3-day inactivity backoff to avoid spamming', () => {
    const h1 = makeHabit({
      id: 'h1',
      name: 'Read',
      category: 'Study',
      reminder: '07:00',
      createdAt: '2026-11-01',
    });
    const store: Store = { habits: [h1], log: {}, customExercises: {} };
    const now = new Date(2026, 10, 9, 10, 0, 0);

    const nudges = planNudges(store, now, { frequency: 'relentless', tone: 'english' });
    expect(nudges).toHaveLength(1);
    expect(nudges[0].title).toContain('CHECK-IN');
    expect(nudges[0].body).toContain('Read');
  });
});
