import { emptyStore, setDone, setSkipped } from '../store';
import {
  WIDGET_MAX_ITEMS,
  applyPendingWidgetToggles,
  buildWidgetSnapshot,
} from '../widget';
import type { Habit, Store } from '../../types';

function makeHabit(id: string, name: string, type: Habit['type'] = 'normal'): Habit {
  return {
    id,
    name,
    icon: 'drop',
    category: type === 'gym' ? 'Gym' : 'Water',
    type,
    days: [0, 1, 2, 3, 4, 5, 6],
    reminder: '08:00',
    intervalNum: 1,
    intervalUnit: 'hours',
    windowFrom: '09:00',
    windowTo: '21:00',
    createdAt: '2026-12-01',
  };
}

describe('widget snapshot and pending toggles', () => {
  test('buildWidgetSnapshot caps items at WIDGET_MAX_ITEMS and computes done/streak', () => {
    const habits = Array.from({ length: 7 }, (_, i) =>
      makeHabit(`h${i + 1}`, `Habit ${i + 1}`)
    );
    let store: Store = { ...emptyStore(), habits };
    store = setDone(store, habits[0], '2026-12-05', true);
    store = setSkipped(store, habits[1], '2026-12-05', true);

    const snap = buildWidgetSnapshot(store, '2026-12-05');
    expect(snap.dateKey).toBe('2026-12-05');
    expect(snap.total).toBe(7);
    expect(snap.done).toBe(1);
    expect(snap.items).toHaveLength(WIDGET_MAX_ITEMS);
    expect(snap.items[0]).toEqual({
      id: 'h1',
      name: 'Habit 1',
      done: true,
      skipped: false,
      isItemsHabit: false,
    });
    expect(snap.items[1]).toEqual({
      id: 'h2',
      name: 'Habit 2',
      done: false,
      skipped: true,
      isItemsHabit: false,
    });
  });

  test('applyPendingWidgetToggles applies matching-day normal habits and ignores stale/gym', () => {
    const normal = makeHabit('h1', 'Water', 'normal');
    const gym = makeHabit('h2', 'Gym', 'gym');
    const store: Store = { ...emptyStore(), habits: [normal, gym] };

    const updated = applyPendingWidgetToggles(
      store,
      [
        { habitId: 'h1', dateKey: '2026-12-05', done: true },
        { habitId: 'h1', dateKey: '2026-12-04', done: false }, // stale date
        { habitId: 'h2', dateKey: '2026-12-05', done: true }, // gym ignored
        { habitId: 'missing', dateKey: '2026-12-05', done: true },
      ],
      '2026-12-05'
    );

    expect(updated.log['2026-12-05']?.h1).toBe(true);
    expect(updated.log['2026-12-05']?.h2).toBeUndefined();
  });
});
