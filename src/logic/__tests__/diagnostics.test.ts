import {
  extractTriggerDate,
  firstItemDriftSeconds,
  formatDiagnosticLine,
  formatDiagnosticsReport,
  formatLocalDateTime,
  formatUtcOffset,
} from '../diagnostics';
import type { PlannedItem } from '../nudges';

describe('diagnostics formatting', () => {
  test('formats local date time and UTC offset', () => {
    const d = new Date(2026, 11, 14, 9, 5, 3);
    expect(formatLocalDateTime(d)).toBe('2026-12-14 09:05:03');
    expect(formatUtcOffset(d)).toMatch(/^UTC[+-]\d{2}:\d{2}$/);
  });

  test('extracts trigger date from expo-notifications trigger shapes', () => {
    const ms = new Date(2026, 11, 14, 9, 0, 0).getTime();
    expect(extractTriggerDate({ type: 'date', value: ms })?.getTime()).toBe(ms);
    expect(extractTriggerDate({ type: 'date', date: new Date(ms) })?.getTime()).toBe(ms);
    expect(extractTriggerDate(ms)?.getTime()).toBe(ms);
    expect(extractTriggerDate(null)).toBeNull();
    expect(extractTriggerDate({})).toBeNull();
  });

  test('computes drift in seconds between earliest planned and scheduled items', () => {
    const planned: PlannedItem[] = [
      {
        id: 'p1',
        kind: 'habit',
        habitId: 'h1',
        title: 'Water',
        body: 'Drink',
        fireAt: new Date(2026, 11, 14, 9, 0, 0),
        alarm: false,
        channelId: null,
      },
    ];
    expect(firstItemDriftSeconds(planned, [])).toBeNull();
    expect(
      firstItemDriftSeconds(planned, [
        { id: 's1', title: 'Water', kind: 'habit', fireAt: new Date(2026, 11, 14, 9, 2, 0) },
      ])
    ).toBe(120);
    expect(
      firstItemDriftSeconds(planned, [
        { id: 's1', title: 'Water', kind: 'habit', fireAt: new Date(2026, 11, 14, 9, 0, 10) },
      ])
    ).toBe(10);
  });

  test('formats full diagnostics report including drift warning and alarm channels', () => {
    const planned: PlannedItem[] = [
      {
        id: 'p1',
        kind: 'alarm',
        habitId: 'h1',
        title: 'Gym',
        body: 'Gym now',
        fireAt: new Date(2026, 11, 14, 9, 0, 0),
        alarm: true,
        channelId: 'alarm-loud-v1',
      },
    ];
    const report = formatDiagnosticsReport({
      notificationStatus: 'granted',
      exactAlarmStatus: 'UNKNOWN',
      timezoneName: 'Asia/Kolkata',
      utcOffset: 'UTC+05:30',
      lastSyncAt: new Date(2026, 11, 14, 8, 30, 0),
      lastPlannedCount: 1,
      lastScheduledCount: 1,
      syncProblems: [{ time: '08:30:00', message: 'Count mismatch' }],
      planned,
      scheduled: [
        {
          id: 'p1',
          title: 'Gym',
          kind: 'alarm',
          channelId: 'alarm-loud-v1',
          fireAt: new Date(2026, 11, 14, 9, 5, 0),
        },
        {
          id: 'p2',
          title: 'Code',
          kind: 'alarm',
          channelId: 'alarm-soft-v1',
          fireAt: new Date(2026, 11, 14, 10, 0, 0),
        },
      ],
    });

    expect(report).toContain('Notification permission: granted');
    expect(report).toContain('Exact alarms: UNKNOWN');
    expect(report).toContain('Time zone: Asia/Kolkata (UTC+05:30)');
    expect(report).toContain('WARNING: First planned and scheduled items differ by 300s (> 60s).');
    expect(report).toContain('[08:30:00] Count mismatch');
    expect(report).toContain('2026-12-14 09:00:00 [alarm] (alarm-loud-v1) Gym');
    expect(report).toContain('2026-12-14 09:05:00 [alarm] (alarm-loud-v1) Gym');
    expect(report).toContain('2026-12-14 10:00:00 [alarm] (alarm-soft-v1) Code');
  });
});
