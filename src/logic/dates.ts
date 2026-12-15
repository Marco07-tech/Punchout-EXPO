import type { DateKey } from '../types';

/** Pad a number to 2 digits (e.g. 5 -> "05"). */
export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Check whether a value is a "YYYY-MM-DD" date key string. */
export function isDateKey(s: unknown): s is DateKey {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

/** Format a local Date as "YYYY-MM-DD". */
export function keyOf(date: Date): DateKey {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

const weekdayCache = new Map<DateKey, number>();
const weekStartCache = new Map<DateKey, DateKey>();

/** Parse a "YYYY-MM-DD" key into a Date at local midnight. */
export function parseKey(key: DateKey): Date {
  return new Date(
    Number(key.slice(0, 4)),
    Number(key.slice(5, 7)) - 1,
    Number(key.slice(8, 10))
  );
}

/** Return a new Date shifted by `n` calendar days in local time. */
export function addDays(date: Date, n: number): Date {
  const d = new Date(date.getTime());
  d.setDate(d.getDate() + n);
  return d;
}

/** Return the "YYYY-MM-DD" key for the day before `key`. */
export function yesterdayKey(key: DateKey): DateKey {
  return keyOf(addDays(parseKey(key), -1));
}

/** Return weekday index where Monday = 0 ... Sunday = 6. */
export function weekdayOf(key: DateKey): number {
  const cached = weekdayCache.get(key);
  if (cached !== undefined) return cached;
  const wd = (parseKey(key).getDay() + 6) % 7;
  if (weekdayCache.size > 4096) weekdayCache.clear();
  weekdayCache.set(key, wd);
  return wd;
}

/** Return the Monday "YYYY-MM-DD" key of the week containing `key`. */
export function weekStart(key: DateKey): DateKey {
  const cached = weekStartCache.get(key);
  if (cached !== undefined) return cached;
  const d = parseKey(key);
  d.setDate(d.getDate() - weekdayOf(key));
  const ws = keyOf(d);
  if (weekStartCache.size > 4096) weekStartCache.clear();
  weekStartCache.set(key, ws);
  return ws;
}

/** Return "Today" as a local "YYYY-MM-DD" key from the given Date. */
export function todayKey(now: Date): DateKey {
  return keyOf(now);
}

const SHORT_WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;
const LONG_WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;
const SHORT_MONTHS = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
] as const;
const LONG_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** Format a date key as "THU, 12 NOV" without relying on device Intl support. */
export function formatReceiptDate(key: DateKey): string {
  const d = parseKey(key);
  const wd = weekdayOf(key);
  return `${SHORT_WEEKDAYS[wd]}, ${pad2(d.getDate())} ${SHORT_MONTHS[d.getMonth()]}`;
}

/** Format a date key as "Thursday, 12 November" without relying on device Intl support. */
export function formatDayHeading(key: DateKey): string {
  const d = parseKey(key);
  const wd = weekdayOf(key);
  return `${LONG_WEEKDAYS[wd]}, ${d.getDate()} ${LONG_MONTHS[d.getMonth()]}`;
}
