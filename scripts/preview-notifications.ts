import { keyOf, pad2 } from '../src/logic/dates';
import { planAll } from '../src/logic/nudges';
import type { Store } from '../src/types';

const now = new Date();
const today = keyOf(now);

const sampleStore: Store = {
  habits: [
    {
      id: 'water-1',
      name: 'Drink Water',
      icon: 'drop',
      category: 'Water',
      type: 'normal',
      days: [0, 1, 2, 3, 4, 5, 6],
      reminder: '09:00',
      intervalNum: 2,
      intervalUnit: 'hours',
      windowFrom: '09:00',
      windowTo: '21:00',
      createdAt: today,
    },
    {
      id: 'gym-1',
      name: 'Evening Gym',
      icon: 'gym',
      category: 'Gym',
      type: 'gym',
      days: [0, 1, 2, 3, 4, 5, 6],
      reminder: '18:30',
      intervalNum: 1,
      intervalUnit: 'hours',
      windowFrom: '09:00',
      windowTo: '21:00',
      createdAt: today,
    },
    {
      id: 'study-1',
      name: 'System Design',
      icon: 'book',
      category: 'Study',
      type: 'items',
      days: [0, 1, 2, 3, 4, 5, 6],
      reminder: '20:00',
      intervalNum: 1,
      intervalUnit: 'hours',
      windowFrom: '09:00',
      windowTo: '21:00',
      createdAt: today,
    },
    {
      id: 'code-1',
      name: 'Side Project',
      icon: 'code',
      category: 'Code',
      type: 'normal',
      days: [0, 1, 2, 3, 4, 5, 6],
      reminder: '21:15',
      intervalNum: 1,
      intervalUnit: 'hours',
      windowFrom: '09:00',
      windowTo: '21:00',
      createdAt: today,
    },
    {
      id: 'screen-1',
      name: 'Screen Break',
      icon: 'home',
      category: 'Break from screen',
      type: 'normal',
      days: [0, 1, 2, 3, 4, 5, 6],
      reminder: '14:00',
      intervalNum: 3,
      intervalUnit: 'hours',
      windowFrom: '10:00',
      windowTo: '19:00',
      createdAt: today,
    },
    {
      id: 'social-1',
      name: 'No Instagram',
      icon: 'info',
      category: 'No social media',
      type: 'normal',
      days: [0, 1, 2, 3, 4, 5, 6],
      reminder: '13:00',
      intervalNum: 1,
      intervalUnit: 'hours',
      windowFrom: '09:00',
      windowTo: '21:00',
      createdAt: today,
    },
    {
      id: 'custom-1',
      name: 'Journal',
      icon: 'info',
      category: 'Custom',
      type: 'normal',
      days: [0, 1, 2, 3, 4, 5, 6],
      reminder: '22:15',
      intervalNum: 1,
      intervalUnit: 'hours',
      windowFrom: '09:00',
      windowTo: '21:00',
      createdAt: today,
    },
  ],
  log: {},
  customExercises: {},
};

const horizonEnd = now.getTime() + 24 * 3600_000;
const items = planAll(sampleStore, now, true).filter(
  (item) => item.fireAt.getTime() <= horizonEnd
);

console.log(`Planned notifications for next 24h (${items.length} total):\n`);
for (const item of items) {
  const d = item.fireAt;
  const stamp = `${keyOf(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  console.log(`[${stamp}] (${item.kind.padEnd(5)}) ${item.title} — ${item.body}`);
}
