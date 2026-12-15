import { addDays, keyOf, parseKey } from '../dates';
import { buildReceiptData } from '../receipt';
import { planNotifications } from '../reminderPlan';
import { buildStats } from '../stats';
import { countCompleteDays, emptyStore } from '../store';
import { computeBestStreak, computeStreak } from '../streaks';
import { buildWidgetSnapshot } from '../widget';
import type { Habit, Log, Store } from '../../types';

function buildWorstCaseStore(daysCount: number, habitsCount: number): {
  store: Store;
  today: string;
} {
  const start = parseKey('2021-01-01');
  const habits: Habit[] = Array.from({ length: habitsCount }, (_, i) => ({
    id: `h_${i}`,
    name: `Habit ${i + 1}`,
    icon: 'drop',
    category: i % 5 === 0 ? 'Gym' : 'Water',
    type: i % 5 === 0 ? 'gym' : 'normal',
    days: [0, 1, 2, 3, 4, 5, 6],
    reminder: '08:00',
    intervalNum: 2,
    intervalUnit: 'hours',
    windowFrom: '09:00',
    windowTo: '21:00',
    createdAt: '2021-01-01',
    alarm: i % 2 === 0,
  }));

  const log: Log = {};
  let today = '2021-01-01';
  for (let d = 0; d < daysCount; d++) {
    const k = keyOf(addDays(start, d));
    today = k;
    const dayLog: Record<string, boolean | Record<string, boolean>> = {};
    for (let h = 0; h < habitsCount; h++) {
      if (h % 5 === 0) {
        dayLog[`h_${h}`] = { Squats: true, Bench: d % 3 !== 0 };
      } else {
        dayLog[`h_${h}`] = (d + h) % 4 !== 0;
      }
    }
    log[k] = dayLog;
  }

  return {
    store: { ...emptyStore(), habits, log },
    today,
  };
}

describe('worst-case performance (100 habits x 2000 days)', () => {
  const { store, today } = buildWorstCaseStore(2000, 100);

  test('core selectors and planners stay fast under max data limits', () => {
    const t0 = performance.now();
    const streak = computeStreak(store, today);
    const bestStreak = computeBestStreak(store, today);
    const completeDays = countCompleteDays(store);
    const stats = buildStats(store, today);
    const receipt = buildReceiptData(store, today);
    const widget = buildWidgetSnapshot(store, today);
    const plan = planNotifications(store, parseKey(today));
    const elapsedMs = performance.now() - t0;

    expect(streak).toBeGreaterThanOrEqual(0);
    expect(bestStreak).toBeGreaterThanOrEqual(0);
    expect(completeDays).toBeGreaterThanOrEqual(0);
    expect(stats.habitRows).toHaveLength(100);
    expect(receipt.items).toHaveLength(100);
    expect(widget.items).toHaveLength(5);
    expect(plan.length).toBeLessThanOrEqual(60);
    expect(elapsedMs).toBeLessThan(5000);
  });
});
