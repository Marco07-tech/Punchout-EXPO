import { NativeModules } from 'react-native';

import type { Habit, Store } from '../../types';
import {
  consumePendingResyncReason,
  getBatteryOptimizationStatus,
  getExactAlarmStatus,
} from '../permission';
import {
  dismissDeliveredForHabit,
  getSyncDiagnostics,
  scheduleSnoozeNotification,
  scheduleTestNotification,
  syncNotifications,
} from '../scheduler';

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
  NativeModules: {
    PunchoutNotifications: undefined as
      | {
          canScheduleExactAlarms?: () => Promise<boolean>;
          isIgnoringBatteryOptimizations?: () => Promise<boolean>;
          consumePendingResyncReason?: () => Promise<string | null>;
        }
      | undefined,
  },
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

const mockPresented: MockRequest[] = [];
const mockDismissNotification = jest.fn(async (id: string) => {
  const idx = mockPresented.findIndex((r) => r.identifier === id);
  if (idx >= 0) mockPresented.splice(idx, 1);
});

jest.mock('expo-notifications', () => ({
  PermissionStatus: { GRANTED: 'granted', DENIED: 'denied', UNDETERMINED: 'undetermined' },
  AndroidImportance: { DEFAULT: 3, HIGH: 6, MAX: 7 },
  AndroidAudioUsage: { ALARM: 4, NOTIFICATION: 5 },
  AndroidAudioContentType: { SONIFICATION: 4 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => undefined),
  setNotificationCategoryAsync: jest.fn(async () => undefined),
  getPresentedNotificationsAsync: jest.fn(async () =>
    mockPresented.map((req) => ({ request: req }))
  ),
  dismissNotificationAsync: (id: string) => mockDismissNotification(id),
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

  test('diff-based sync skips cancelling and re-scheduling unchanged notifications', async () => {
    const store: Store = { habits: [makeHabit()], log: {}, customExercises: {} };
    const now = new Date(2026, 11, 14, 8, 0, 0);

    await syncNotifications(store, false, now);
    const initialCount = mockScheduled.length;
    expect(initialCount).toBeGreaterThan(0);

    jest.clearAllMocks();

    // Second sync with identical store & time should be a no-op.
    await syncNotifications(store, false, now);
    expect(mockCancelScheduled).not.toHaveBeenCalled();
    expect(mockSchedule).not.toHaveBeenCalled();
    expect(mockScheduled).toHaveLength(initialCount);
  });

  test('diff-based sync only updates modified or removed habits', async () => {
    const habit1 = makeHabit({ id: 'h1', name: 'Code', reminder: '09:00' });
    const habit2 = makeHabit({ id: 'h2', name: 'Read', category: 'Study', reminder: '18:00' });
    const store: Store = { habits: [habit1, habit2], log: {}, customExercises: {} };
    const now = new Date(2026, 11, 14, 8, 0, 0);

    await syncNotifications(store, false, now);
    jest.clearAllMocks();

    // Change habit2 reminder time; habit1 notifications should stay untouched.
    const updatedHabit2 = { ...habit2, reminder: '19:00' };
    await syncNotifications({ habits: [habit1, updatedHabit2], log: {}, customExercises: {} }, false, now);

    expect(mockCancelScheduled).toHaveBeenCalled();
    for (const call of mockCancelScheduled.mock.calls) {
      expect(call[0]).toMatch(/^h2-/);
    }
    for (const call of mockSchedule.mock.calls) {
      expect(call[0].identifier).toMatch(/^h2-/);
    }
  });

  test('scheduleTestNotification schedules a test reminder when permission is granted', async () => {
    const res = await scheduleTestNotification(5);
    expect(res).toEqual({ ok: true });
    expect(mockSchedule).toHaveBeenCalledTimes(1);
    expect(mockSchedule.mock.calls[0][0].content.data?.kind).toBe('test');
  });

  test('scheduleTestNotification returns permission_denied when permission is not granted', async () => {
    mockPermissionStatus = 'denied';
    const res = await scheduleTestNotification(5);
    expect(res).toEqual({ ok: false, reason: 'permission_denied' });
    expect(mockSchedule).not.toHaveBeenCalled();
  });

  test('scheduleSnoozeNotification schedules a one-off snooze with categoryIdentifier', async () => {
    const ok = await scheduleSnoozeNotification({
      title: 'Code',
      body: 'Laptop khol. Abhi.',
      kind: 'habit',
      habitId: 'h1',
      minutes: 15,
    });
    expect(ok).toBe(true);
    expect(mockSchedule).toHaveBeenCalledTimes(1);
    expect(mockSchedule.mock.calls[0][0].identifier).toMatch(/^snooze-h1-/);
  });

  test('dismissDeliveredForHabit dismisses matching habit notifications and nudges when all done', async () => {
    mockPresented.length = 0;
    mockPresented.push(
      { identifier: 'p1', content: { data: { habitId: 'h1', kind: 'habit' } }, trigger: { type: 'date' } },
      { identifier: 'p2', content: { data: { habitId: 'h2', kind: 'habit' } }, trigger: { type: 'date' } },
      { identifier: 'n1', content: { data: { habitId: null, kind: 'nudge' } }, trigger: { type: 'date' } }
    );

    await dismissDeliveredForHabit('h1', true);
    expect(mockDismissNotification).toHaveBeenCalledWith('p1');
    expect(mockDismissNotification).toHaveBeenCalledWith('n1');
    expect(mockDismissNotification).not.toHaveBeenCalledWith('p2');
  });

  test('native Android checks fall back to UNKNOWN when module is absent and report live values when present', async () => {
    NativeModules.PunchoutNotifications = undefined;
    expect(await getExactAlarmStatus()).toBe('UNKNOWN');
    expect(await getBatteryOptimizationStatus()).toBe('UNKNOWN');
    expect(await consumePendingResyncReason()).toBeNull();

    NativeModules.PunchoutNotifications = {
      canScheduleExactAlarms: async () => true,
      isIgnoringBatteryOptimizations: async () => false,
      consumePendingResyncReason: async () => 'android.intent.action.BOOT_COMPLETED',
    };
    expect(await getExactAlarmStatus()).toBe('ALLOWED');
    expect(await getBatteryOptimizationStatus()).toBe('OPTIMIZED');
    expect(await consumePendingResyncReason()).toBe('android.intent.action.BOOT_COMPLETED');
    NativeModules.PunchoutNotifications = undefined;
  });
});
