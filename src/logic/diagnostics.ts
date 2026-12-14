import { keyOf, pad2 } from './dates';
import type { PlannedItem } from './nudges';

export interface ScheduledDiagnosticItem {
  id: string;
  title: string;
  kind: string;
  channelId?: string | null;
  fireAt: Date | null;
}

export interface SyncProblemEntry {
  time: string;
  message: string;
}

export interface DiagnosticsReportInput {
  notificationStatus: string;
  exactAlarmStatus: string;
  timezoneName: string;
  utcOffset: string;
  lastSyncAt: Date | null;
  lastPlannedCount: number;
  lastScheduledCount: number;
  syncProblems: readonly SyncProblemEntry[];
  planned: readonly PlannedItem[];
  scheduled: readonly ScheduledDiagnosticItem[];
}

/** Format a Date in local time as "YYYY-MM-DD HH:MM:SS". */
export function formatLocalDateTime(date: Date): string {
  return `${keyOf(date)} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

/** Format the local UTC offset for `date` as e.g. "UTC+05:30" or "UTC-04:00". */
export function formatUtcOffset(date: Date): string {
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const hh = Math.floor(abs / 60);
  const mm = abs % 60;
  return `UTC${sign}${pad2(hh)}:${pad2(mm)}`;
}

/** Return the device IANA time zone name if available, otherwise "Unknown". */
export function getTimezoneName(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Unknown';
  } catch {
    return 'Unknown';
  }
}

/** Extract a local Date from an expo-notifications trigger object, or null if unknown. */
export function extractTriggerDate(trigger: unknown): Date | null {
  if (trigger instanceof Date) {
    return Number.isNaN(trigger.getTime()) ? null : trigger;
  }
  if (typeof trigger === 'number' && Number.isFinite(trigger)) {
    return new Date(trigger);
  }
  if (!trigger || typeof trigger !== 'object') {
    return null;
  }
  const obj = trigger as Record<string, unknown>;
  const raw = obj.value ?? obj.date ?? obj.timestamp;
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return new Date(raw);
  }
  if (typeof raw === 'string' && raw.length > 0) {
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

/**
 * Return the absolute difference in seconds between the earliest planned item
 * and the earliest scheduled item, or null if either list has no dated items.
 */
export function firstItemDriftSeconds(
  planned: readonly PlannedItem[],
  scheduled: readonly ScheduledDiagnosticItem[]
): number | null {
  if (planned.length === 0) return null;
  const scheduledDates = scheduled
    .map((s) => s.fireAt)
    .filter((d): d is Date => d !== null)
    .sort((a, b) => a.getTime() - b.getTime());
  if (scheduledDates.length === 0) return null;

  const earliestPlanned = [...planned].sort(
    (a, b) => a.fireAt.getTime() - b.fireAt.getTime()
  )[0];
  return Math.round(Math.abs(scheduledDates[0].getTime() - earliestPlanned.fireAt.getTime()) / 1000);
}

/** Format a single planned or scheduled diagnostic row for display and clipboard export. */
export function formatDiagnosticLine(
  fireAt: Date | null,
  kind: string,
  title: string,
  channelId?: string | null
): string {
  const timeStr = fireAt ? formatLocalDateTime(fireAt) : 'Unknown time';
  const channelPart = kind === 'alarm' && channelId ? ` (${channelId})` : '';
  return `${timeStr} [${kind}]${channelPart} ${title}`;
}

/** Build a plain-text diagnostics report suitable for copying to the clipboard. */
export function formatDiagnosticsReport(input: DiagnosticsReportInput): string {
  const lines: string[] = [
    'Punchout Reminder Diagnostics',
    `Notification permission: ${input.notificationStatus}`,
    `Exact alarms: ${input.exactAlarmStatus}`,
    `Time zone: ${input.timezoneName} (${input.utcOffset})`,
    `Last sync: ${input.lastSyncAt ? formatLocalDateTime(input.lastSyncAt) : 'Never'} (${input.lastScheduledCount} scheduled / ${input.lastPlannedCount} planned)`,
  ];

  const drift = firstItemDriftSeconds(input.planned, input.scheduled);
  if (drift !== null && drift > 60) {
    lines.push(`WARNING: First planned and scheduled items differ by ${drift}s (> 60s).`);
  }

  lines.push('');
  lines.push('Sync problems:');
  if (input.syncProblems.length === 0) {
    lines.push('  None');
  } else {
    for (const p of input.syncProblems) {
      lines.push(`  [${p.time}] ${p.message}`);
    }
  }

  lines.push('');
  lines.push('Planned by the app (next 10):');
  const topPlanned = input.planned.slice(0, 10);
  if (topPlanned.length === 0) {
    lines.push('  None');
  } else {
    for (const item of topPlanned) {
      const ch = item.kind === 'alarm' ? item.channelId : null;
      lines.push(`  ${formatDiagnosticLine(item.fireAt, item.kind, item.title, ch)}`);
    }
  }

  lines.push('');
  lines.push('Scheduled in the system (next 10):');
  const sortedScheduled = [...input.scheduled]
    .sort((a, b) => {
      if (!a.fireAt && !b.fireAt) return 0;
      if (!a.fireAt) return 1;
      if (!b.fireAt) return -1;
      return a.fireAt.getTime() - b.fireAt.getTime();
    })
    .slice(0, 10);
  if (sortedScheduled.length === 0) {
    lines.push('  None');
  } else {
    for (const item of sortedScheduled) {
      lines.push(
        `  ${formatDiagnosticLine(item.fireAt, item.kind, item.title, item.channelId)}`
      );
    }
  }

  return lines.join('\n');
}
