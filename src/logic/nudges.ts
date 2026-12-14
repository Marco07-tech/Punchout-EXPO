import { NUDGE_MESSAGES, hashString } from '../notifications/messages';
import type { DateKey, Store } from '../types';
import { addDays, keyOf, pad2, parseKey } from './dates';
import {
  HABIT_REMINDER_CAP,
  planNotifications,
  type PlannedNotification,
} from './reminderPlan';
import { allDoneToday, scheduledOn } from './store';

export const NUDGE_WINDOW_FROM = '10:00';
export const NUDGE_WINDOW_TO = '22:00';
export const NUDGE_MIN_GAP_MIN = 40;
export const NUDGE_MAX_GAP_MIN = 60;
export const NUDGE_HORIZON_HOURS = 24;
export const NUDGE_CAP = 16;
export const COLLISION_MINUTES = 5;
export const TOTAL_NOTIFICATION_CAP = 60;

const MIN_LEAD_MS = 30_000;

export interface PlannedNudge {
  id: string;
  kind: 'nudge';
  habitId: null;
  title: 'Punchout';
  body: string;
  fireAt: Date;
}

export type PlannedItem = PlannedNotification | PlannedNudge;

function parseHhMm(hhmm: string): number {
  const [hh, mm] = hhmm.split(':').map(Number);
  return hh * 60 + mm;
}

/** Deterministic 32-bit PRNG (mulberry32). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic nudge times ("HH:MM") for `dateKey` between 10:00 and 22:00,
 * starting with a 0..20 minute offset and stepping by 40..60 minutes.
 */
export function nudgeTimesFor(dateKey: DateKey): string[] {
  const startMin = parseHhMm(NUDGE_WINDOW_FROM);
  const endMin = parseHhMm(NUDGE_WINDOW_TO);
  const rng = mulberry32(hashString(`nudge-times:${dateKey}`));

  const initialOffset = Math.floor(rng() * 21); // 0..20 minutes
  let current = startMin + initialOffset;
  const times: string[] = [];

  while (current <= endMin) {
    const hh = Math.floor(current / 60);
    const mm = current % 60;
    times.push(`${pad2(hh)}:${pad2(mm)}`);
    const gap =
      NUDGE_MIN_GAP_MIN + Math.floor(rng() * (NUDGE_MAX_GAP_MIN - NUDGE_MIN_GAP_MIN + 1));
    current += gap;
  }

  return times;
}

/**
 * Pick a nudge message from a seeded Fisher-Yates shuffle for `dateKey`,
 * ensuring no repeats within a day until the list is exhausted.
 */
export function nudgeMessageFor(dateKey: DateKey, index: number): string {
  const pool = [...NUDGE_MESSAGES];
  const rng = mulberry32(hashString(`nudge-messages:${dateKey}`));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  const safeIndex = Math.max(0, Math.floor(index));
  return pool[safeIndex % pool.length];
}

/**
 * Plan random nudge notifications for the next 24 hours.
 * Returns [] when disabled or when the store has no habits.
 */
export function planNudges(
  store: Store,
  now: Date,
  enabled: boolean
): PlannedNudge[] {
  if (!enabled || store.habits.length === 0) {
    return [];
  }

  const today = keyOf(now);
  const minFireMs = now.getTime() + MIN_LEAD_MS;
  const maxFireMs = now.getTime() + NUDGE_HORIZON_HOURS * 3600_000;
  const collisionMs = COLLISION_MINUTES * 60_000;

  const doneToday =
    scheduledOn(store, today).length > 0 && allDoneToday(store, today);

  // Compute habit reminder timestamps to avoid firing a nudge within 5 minutes of one.
  const habitTimes = planNotifications(store, now, {
    horizonDays: 2,
    cap: HABIT_REMINDER_CAP,
  }).map((item) => item.fireAt.getTime());

  const nudges: PlannedNudge[] = [];

  for (let offset = 0; offset <= 1; offset++) {
    if (offset === 0 && doneToday) {
      continue;
    }
    const dayKey = keyOf(addDays(now, offset));
    const baseMidnight = parseKey(dayKey);
    const year = baseMidnight.getFullYear();
    const month = baseMidnight.getMonth();
    const dayOfMonth = baseMidnight.getDate();

    const times = nudgeTimesFor(dayKey);
    for (let i = 0; i < times.length; i++) {
      const time = times[i];
      const [hh, mm] = time.split(':').map(Number);
      const fireAt = new Date(year, month, dayOfMonth, hh, mm, 0, 0);
      const fireMs = fireAt.getTime();

      // Must be strictly > 30s in the future and within 24 hours of now.
      if (fireMs <= minFireMs || fireMs > maxFireMs) {
        continue;
      }

      const collides = habitTimes.some((ht) => Math.abs(fireMs - ht) <= collisionMs);
      if (collides) {
        continue;
      }

      nudges.push({
        id: `nudge-${dayKey}-${time}`,
        kind: 'nudge',
        habitId: null,
        title: 'Punchout',
        body: nudgeMessageFor(dayKey, i),
        fireAt,
      });

      if (nudges.length >= NUDGE_CAP) {
        return nudges;
      }
    }
  }

  return nudges;
}

/**
 * Combine habit reminders (cap 44) and nudges (cap 16), sorted by fire time,
 * up to 60 total notifications.
 */
export function planAll(
  store: Store,
  now: Date,
  nudgesEnabled: boolean
): PlannedItem[] {
  const reminders = planNotifications(store, now, { cap: HABIT_REMINDER_CAP });
  const nudges = planNudges(store, now, nudgesEnabled);
  const combined: PlannedItem[] = [...reminders, ...nudges];

  combined.sort((a, b) => {
    const diff = a.fireAt.getTime() - b.fireAt.getTime();
    if (diff !== 0) return diff;
    if (a.kind === b.kind) return 0;
    if (a.kind === 'nudge') return 1;
    if (b.kind === 'nudge') return -1;
    return 0;
  });

  return combined.slice(0, TOTAL_NOTIFICATION_CAP);
}
