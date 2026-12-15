import type { DateKey, Store } from '../types';
import { formatReceiptDate } from './dates';
import { dayExercises, habitNote, isHabitDone, isHabitSkipped, scheduledOn } from './store';
import { computeStreak } from './streaks';

export interface ReceiptItem {
  id: string;
  name: string;
  done: boolean;
  skipped: boolean;
  note: string;
  items: string[];
}

export interface ReceiptData {
  title: 'PUNCHOUT';
  dateLine: string;
  items: ReceiptItem[];
  doneCount: number;
  totalCount: number;
  doneSummary: string;
  streak: number;
  streakText: string;
  footer: 'See you tomorrow.';
}

/** Return singular " DAY" for 1 and plural " DAYS" otherwise. */
export function dayWord(n: number): string {
  return n === 1 ? ' DAY' : ' DAYS';
}

/** Build structured data for Today's Bill / Receipt without rendering. */
export function buildReceiptData(store: Store, today: DateKey): ReceiptData {
  const list = scheduledOn(store, today);
  const doneCount = list.filter((h) => isHabitDone(store, h, today)).length;
  const totalCount = list.length;
  const streak = computeStreak(store, today);
  const dateLine = formatReceiptDate(today);

  const items: ReceiptItem[] = list.map((h) => ({
    id: h.id,
    name: h.name,
    done: isHabitDone(store, h, today),
    skipped: isHabitSkipped(store, h.id, today),
    note: habitNote(store, h.id, today),
    items: h.type === 'gym' || h.type === 'items' ? dayExercises(store, today, h.id) : [],
  }));

  return {
    title: 'PUNCHOUT',
    dateLine,
    items,
    doneCount,
    totalCount,
    doneSummary: `${doneCount} of ${totalCount} done`,
    streak,
    streakText: `${streak}${dayWord(streak)} streak`,
    footer: 'See you tomorrow.',
  };
}

/** Format receipt data as a single accessible text block for screen readers. */
export function formatReceiptAccessibleText(receipt: ReceiptData): string {
  const lines = [receipt.title, receipt.dateLine];
  for (const item of receipt.items) {
    const status = item.done ? 'Done' : item.skipped ? 'Skipped' : 'Pending';
    const sub = item.items.length > 0 ? ` — ${item.items.join(', ')}` : '';
    const notePart = item.note ? ` (${item.note})` : '';
    lines.push(`${status}: ${item.name}${sub}${notePart}`);
  }
  lines.push(receipt.doneSummary);
  lines.push(receipt.streakText);
  lines.push(receipt.footer);
  return lines.join('. ');
}
