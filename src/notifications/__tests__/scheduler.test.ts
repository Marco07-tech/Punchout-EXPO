import type { Habit, Store } from '../../types';
import { getSyncDiagnostics, syncNotifications } from '../scheduler';

interface MockRequest {
  identifier: string;
  content: { title?: string; body?: string; data?: Record<string, unknown> };
  trigger: { type: string; value?: number; date?: Date };
}

let mockScheduled: MockRequest[] = [];
let mockPermissionStatus = 'granted';
let simulateDropOnReadback = false;

jest.mock('react-native', () => ({
  Platform: { OS: 'android', Version: 34 },
  Linking: { openSettings: jest.fn() },
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { android: { package: 'com.marco07tech.punchout' } } },
}));

jest.mock('expo-intent-launcher', () => ({
  ActivityAction: {
    REQUEST_SCHEDULE_EXACT_ALARM: 'android.settings.REQUEST_SCHEDULE_EXACT_ALARM',
    IGNORE_BATTERY_OPTIMIZATION_SETTINGS: 'android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS',
  },
  startActivityAsync: jest.fn(),
}));

const mockCancelScheduled = jest.fn(async (id: string) => {
  mockScheduled = mockScheduled.filter((r) => r.identifier !== id);
});
const mockCancelAll = jest.fn(async () => {
  mockScheduled = [];
});
const defaultGetAllScheduled = async (): Promise<MockRequest[]> => {
  if (simulateDropOnReadback) {
    return mockScheduled.slice(1);
  }
  return [...mockScheduled];
};
const mockGetAllScheduled = jest.fn(defaultGetAllScheduled);
const mockSchedule = jest.fn(async (input: {
  identifier?: string;
  content: { title?: string; body?: string; data?: Record<string, unknown> };
  trigger: { type: string; date: Date };
}) => {
  const id = input.identifier ?? `id-${mockScheduled.length}`;
  mockScheduled.push({
    identifier: id,
    content: input.content,
    trigger: { type: 'date', value: input.trigger.date.getTime() },
  });
  return id;
});

jest.mock('expo-notifications', () => ({
  PermissionStatus: { GRANTED: 'granted', DENIED: 'denied', UNDETERMINED: 'undetermined' },
  AndroidImportance: { DEFAULT: 3, HIGH: 6, MAX: 7 },
  AndroidAudioUsage: { ALARM: 4, NOTIFICATION: 5 },
  AndroidAudioContentType: { SONIFICATION: 4 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => undefined),
  getPermissionsAsync: jest.fn(async () => ({ status: mockPermissionStatus })),
  requestPermissionsAsync: jest.fn(async () => ({ status: mockPermissionStatus })),
  getAllScheduledNotificationsAsync: () => mockGetAllScheduled(),
  cancelScheduledNotificationAsync: (id: string) => mockCancelScheduled(id),
  cancelAllScheduledNotificationsAsync: () => mockCancelAll(),
  scheduleNotificationAsync: (input: {
    identifier?: string;
    content: { title?: string; body?: string; data?: Record<string, unknown> };
    trigger: { type: string; date: Date };
  }) => mockSchedule(input),
}));

const makeHabit = (overrides: Partial<Habit> = {}): Habit => ({
  id: 'h1',
  name: 'Code',
  icon: 'code',
  category: 'Code',
  type: 'normal',
  days: [0, 1, 2, 3, 4, 5, 6],
  reminder: '09:00',
  intervalNum: 1,
  intervalUnit: 'hours',
  windowFrom: '09:00',
  windowTo: '21:00',
  createdAt: '2026-12-14',
  ...overrides,
});

describe('notification scheduler safety', () => {
  beforeEach(() => {
    mockScheduled = [];
    mockPermissionStatus = 'granted';
    simulateDropOnReadback = false;
    jest.clearAllMocks();
    mockGetAllScheduled.mockImplementation(defaultGetAllScheduled);
  });

  test('preserves notifications due within the next 30 seconds and cancels later ones', async () => {
    const now = new Date(2026, 11, 14, 8, 59, 45); // 15s before 09:00:00
    const imminentTime = new Date(2026, 11, 14, 9, 0, 0).getTime();
    const staleTime = new Date(2026, 11, 14, 15, 0, 0).getTime();

    mockScheduled = [
      {
        identifier: 'h1-2026-12-14-09:00',
        content: { title: 'Code', data: { kind: 'habit' } },
        trigger: { type: 'date', value: imminentTime },
      },
      {
        identifier: 'stale-item',
        content: { title: 'Old', data: { kind: 'habit' } },
        trigger: { type: 'date', value: staleTime },
      },
    ];

    const store: Store = { habits: [makeHabit()], log: {}, customExercises: {} };
    await syncNotifications(store, false, now);

    // The imminent notification must NOT be cancelled or duplicated.
    expect(mockCancelScheduled).toHaveBeenCalledWith('stale-item');
    expect(mockCancelScheduled).not.toHaveBeenCalledWith('h1-2026-12-14-09:00');
    expect(mockScheduled.filter((r) => r.identifier === 'h1-2026-12-14-09:00')).toHaveLength(1);

    // Every newly scheduled item must be strictly > 30s after now.
    for (const call of mockSchedule.mock.calls) {
      expect(call[0].trigger.date.getTime()).toBeGreaterThan(now.getTime() + 30_000);
    }
  });

  test('serializes concurrent syncNotifications calls so two syncs never run at once', async () => {
    let activeSyncs = 0;
    let maxConcurrent = 0;

    mockGetAllScheduled.mockImplementation(async () => {
      activeSyncs++;
      maxConcurrent = Math.max(maxConcurrent, activeSyncs);
      await new Promise((resolve) => setTimeout(resolve, 15));
      activeSyncs--;
      return [...mockScheduled];
    });

    const store: Store = { habits: [makeHabit()], log: {}, customExercises: {} };
    const now = new Date(2026, 11, 14, 8, 0, 0);

    await Promise.all([
      syncNotifications(store, false, now),
      syncNotifications(store, false, now),
    ]);

    expect(maxConcurrent).toBe(1);
  });

  test('logs a sync problem when readback count differs from planned count', async () => {
    simulateDropOnReadback = true;
    const store: Store = { habits: [makeHabit()], log: {}, customExercises: {} };
    const now = new Date(2026, 11, 14, 8, 0, 0);

    const beforeCount = getSyncDiagnostics().syncProblems.length;
    await syncNotifications(store, false, now);
    const diag = getSyncDiagnostics();

    expect(diag.lastScheduledCount).toBe(diag.lastPlannedCount - 1);
    expect(diag.syncProblems.length).toBeGreaterThan(beforeCount);
    expect(diag.syncProblems[diag.syncProblems.length - 1].message).toContain('differs from planned');
  });
});
