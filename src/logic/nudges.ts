import {
  NUDGE_MESSAGES,
  hashString,
  targetedNudgeCopy,
} from '../notifications/messages';
import type { NudgeFrequency, NudgeTone } from '../storage/storage';
import type { DateKey, Store } from '../types';
import { addDays, keyOf, pad2, parseKey } from './dates';
import {
  HABIT_REMINDER_CAP,
  planNotifications,
  type PlannedNotification,
} from './reminderPlan';
import {
  allDoneToday,
  countCompleteDays,
  habitCount,
  isHabitDone,
  isHabitHandled,
  scheduledOn,
} from './store';
import { computeStreak } from './streaks';

export type { NudgeFrequency, NudgeTone };

export interface NudgePlanConfig {
  frequency?: NudgeFrequency;
  mutedDate?: DateKey | null;
  tone?: NudgeTone;
}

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
  habitId: string | null;
  title: string;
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

function resolveNudgeConfig(config: boolean | NudgePlanConfig): {
  frequency: NudgeFrequency;
  mutedDate: DateKey | null;
  tone: NudgeTone;
} {
  if (typeof config === 'boolean') {
    return { frequency: config ? 'relentless' : 'off', mutedDate: null, tone: 'hinglish' };
  }
  return {
    frequency: config.frequency ?? 'normal',
    mutedDate: config.mutedDate ?? null,
    tone: config.tone ?? 'hinglish',
  };
}

/**
 * Return true when the user has at least one active habit created >= `days` ago
 * and has zero completions across the last `days` calendar days (Duolingo-style backoff).
 */
export function isUserInactiveForDays(store: Store, today: DateKey, days = 3): boolean {
  const todayDate = parseKey(today);
  const cutoffKey = keyOf(addDays(todayDate, -days));
  const hasMatureHabit = store.habits.some((h) => !h.archived && h.createdAt <= cutoffKey);
  if (!hasMatureHabit) return false;

  for (let i = 1; i <= days; i++) {
    const k = keyOf(addDays(todayDate, -i));
    for (const h of store.habits) {
      if (!h.archived && isHabitDone(store, h, k)) {
        return false;
      }
    }
  }
  return true;
}

function selectSlotsForFrequency(times: string[], frequency: NudgeFrequency): string[] {
  if (times.length === 0 || frequency === 'off') return [];
  if (frequency === 'relentless') return times;

  const targetCount = frequency === 'light' ? 2 : 4;
  if (times.length <= targetCount) return times;

  const picked: string[] = [];
  const step = (times.length - 1) / Math.max(1, targetCount - 1);
  for (let i = 0; i < targetCount; i++) {
    const idx = Math.min(times.length - 1, Math.round(i * step));
    if (!picked.includes(times[idx])) {
      picked.push(times[idx]);
    }
  }
  return picked;
}

/**
 * Plan nudge notifications across the configured cadence and horizon.
 * Returns [] when disabled/off or when the store has no habits.
 */
export function planNudges(
  store: Store,
  now: Date,
  config: boolean | NudgePlanConfig
): PlannedNudge[] {
  const { frequency, mutedDate, tone } = resolveNudgeConfig(config);
  const activeHabits = store.habits.filter((h) => !h.archived);
  if (frequency === 'off' || activeHabits.length === 0) {
    return [];
  }

  const today = keyOf(now);
  const minFireMs = now.getTime() + MIN_LEAD_MS;
  const horizonHours =
    frequency === 'light'
      ? 120
      : frequency === 'normal'
        ? 96
        : NUDGE_HORIZON_HOURS;
  const maxDayOffset = Math.ceil(horizonHours / 24);
  const maxFireMs = now.getTime() + horizonHours * 3600_000;
  const collisionMs = COLLISION_MINUTES * 60_000;

  const doneToday =
    (scheduledOn(store, today).length > 0 && allDoneToday(store, today)) ||
    mutedDate === today;
  const inactiveBackoff = isUserInactiveForDays(store, today, 3);
  const streak = computeStreak(store, today);
  const orderNumber = String(countCompleteDays(store)).padStart(4, '0');

  // Compute habit reminder timestamps to avoid firing a nudge within 5 minutes of one.
  const habitTimes = planNotifications(store, now, {
    horizonDays: maxDayOffset + 1,
    cap: HABIT_REMINDER_CAP,
  }).map((item) => item.fireAt.getTime());

  const nudges: PlannedNudge[] = [];

  for (let offset = 0; offset <= maxDayOffset; offset++) {
    if (offset === 0 && doneToday) {
      continue;
    }
    const dayKey = keyOf(addDays(now, offset));
    const scheduledForDay = scheduledOn(store, dayKey);
    const pendingHabits =
      offset === 0
        ? scheduledForDay.filter((h) => !isHabitHandled(store, h, dayKey))
        : scheduledForDay;

    if (pendingHabits.length === 0) {
      continue;
    }

    const baseMidnight = parseKey(dayKey);
    const year = baseMidnight.getFullYear();
    const month = baseMidnight.getMonth();
    const dayOfMonth = baseMidnight.getDate();
    const dayOffsetSeed = hashString(`nudge-habit:${dayKey}`) % pendingHabits.length;

    const times = selectSlotsForFrequency(nudgeTimesFor(dayKey), frequency);
    for (let i = 0; i < times.length; i++) {
      const time = times[i];
      const [hh, mm] = time.split(':').map(Number);
      const fireAt = new Date(year, month, dayOfMonth, hh, mm, 0, 0);
      const fireMs = fireAt.getTime();

      // Must be strictly > 30s in the future and within horizon of now.
      if (fireMs <= minFireMs || fireMs > maxFireMs) {
        continue;
      }

      const collides = habitTimes.some((ht) => Math.abs(fireMs - ht) <= collisionMs);
      if (collides) {
        continue;
      }

      const targetHabit = pendingHabits[(dayOffsetSeed + i) % pendingHabits.length];
      const countToday = offset === 0 ? habitCount(store, targetHabit, dayKey) : 0;
      const copy = targetedNudgeCopy({
        habit: targetHabit,
        dateKey: dayKey,
        slotIndex: i,
        hour: hh,
        pendingCount: pendingHabits.length,
        totalCount: scheduledForDay.length,
        streak,
        countToday,
        orderNumber,
        tone,
        inactiveBackoff,
      });

      nudges.push({
        id: `nudge-${dayKey}-${time}`,
        kind: 'nudge',
        habitId: targetHabit.id,
        title: copy.title,
        body: copy.body,
        fireAt,
      });

      if (inactiveBackoff || nudges.length >= NUDGE_CAP) {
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
  nudgesConfig: boolean | NudgePlanConfig
): PlannedItem[] {
  const reminders = planNotifications(store, now, { cap: HABIT_REMINDER_CAP });
  const nudges = planNudges(store, now, nudgesConfig);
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
