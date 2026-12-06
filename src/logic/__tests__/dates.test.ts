import {
  addDays,
  isDateKey,
  keyOf,
  parseKey,
  todayKey,
  weekdayOf,
  weekStart,
  yesterdayKey,
} from '../dates';

describe('dates', () => {
  test('isDateKey validates YYYY-MM-DD strings', () => {
    expect(isDateKey('2026-11-09')).toBe(true);
    expect(isDateKey('2026-1-9')).toBe(false);
    expect(isDateKey('not-a-date')).toBe(false);
    expect(isDateKey(null)).toBe(false);
    expect(isDateKey(12345)).toBe(false);
  });

  test('parseKey returns Date at local midnight and keyOf formats local date', () => {
    const d = parseKey('2026-11-09');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(10); // November = 10
    expect(d.getDate()).toBe(9);
    expect(d.getHours()).toBe(0);
    expect(d.getMinutes()).toBe(0);
    expect(d.getSeconds()).toBe(0);
    expect(keyOf(d)).toBe('2026-11-09');
  });

  test('todayKey uses the passed Date in local time', () => {
    const now = new Date(2026, 10, 15, 23, 45, 0);
    expect(todayKey(now)).toBe('2026-11-15');
  });

  test('addDays and yesterdayKey shift local calendar days', () => {
    const mon = parseKey('2026-11-09');
    expect(keyOf(addDays(mon, 6))).toBe('2026-11-15');
    expect(keyOf(addDays(mon, -1))).toBe('2026-11-08');
    expect(yesterdayKey('2026-11-09')).toBe('2026-11-08');
  });

  test('weekdayOf returns Monday=0 ... Sunday=6', () => {
    expect(weekdayOf('2026-11-09')).toBe(0); // Monday
    expect(weekdayOf('2026-11-10')).toBe(1); // Tuesday
    expect(weekdayOf('2026-11-11')).toBe(2); // Wednesday
    expect(weekdayOf('2026-11-12')).toBe(3); // Thursday
    expect(weekdayOf('2026-11-13')).toBe(4); // Friday
    expect(weekdayOf('2026-11-14')).toBe(5); // Saturday
    expect(weekdayOf('2026-11-15')).toBe(6); // Sunday
  });

  test('weekStart returns Monday for any day in that Mon-Sun week', () => {
    expect(weekStart('2026-11-09')).toBe('2026-11-09'); // Monday
    expect(weekStart('2026-11-12')).toBe('2026-11-09'); // Thursday
    expect(weekStart('2026-11-15')).toBe('2026-11-09'); // Sunday -> same week's Monday
    expect(weekStart('2026-11-16')).toBe('2026-11-16'); // Next Monday -> new week
  });
});
