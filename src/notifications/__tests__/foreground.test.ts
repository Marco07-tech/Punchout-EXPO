const mockPlaySound = jest.fn(async (_name: string) => undefined);
const mockVibrate = jest.fn();
const mockImpactAsync = jest.fn(async () => undefined);
const mockNotificationAsync = jest.fn(async () => undefined);

jest.mock('react-native', () => ({
  Platform: { OS: 'android', Version: 34 },
  Linking: { openSettings: jest.fn() },
  Vibration: { vibrate: mockVibrate },
}));

jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Error: 'error' },
  impactAsync: mockImpactAsync,
  notificationAsync: mockNotificationAsync,
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { android: { package: 'com.marco07tech.punchout' } } },
}));

jest.mock('expo-intent-launcher', () => ({
  ActivityAction: {},
  startActivityAsync: jest.fn(),
}));

jest.mock('expo-notifications', () => ({
  PermissionStatus: { GRANTED: 'granted', DENIED: 'denied', UNDETERMINED: 'undetermined' },
  AndroidImportance: { DEFAULT: 3, HIGH: 6, MAX: 7 },
  AndroidAudioUsage: { ALARM: 4, NOTIFICATION: 5 },
  AndroidAudioContentType: { SONIFICATION: 4 },
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
}));

jest.mock('../../feedback/sound', () => ({
  playSound: (name: string) => mockPlaySound(name),
  recoverSoundsOnForeground: jest.fn(),
  setSoundEnabled: jest.fn(),
  setSoundVolume: jest.fn(),
  stopAllSounds: jest.fn(),
}));

import * as feedback from '../../feedback/feedback';
import type { Habit, Store } from '../../types';
import { handleForegroundNotification } from '../foreground';

const makeHabit = (overrides: Partial<Habit> = {}): Habit => ({
  id: 'h1',
  name: 'Gym',
  icon: 'gym',
  category: 'Gym',
  type: 'gym',
  days: [0, 1, 2, 3, 4, 5, 6],
  reminder: '09:00',
  intervalNum: 1,
  intervalUnit: 'hours',
  windowFrom: '09:00',
  windowTo: '21:00',
  createdAt: '2026-12-14',
  alarm: true,
  ...overrides,
});

describe('foreground alarm and reminder handling', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    feedback.configure({ sound: true, vibration: true });
  });

  test('alarm item triggers punchout_alarm and strong vibration, normal reminder does not', () => {
    const store: Store = { habits: [makeHabit()], log: {}, customExercises: {} };
    const onBanner = jest.fn();

    handleForegroundNotification({
      kind: 'alarm',
      habitId: 'h1',
      title: 'Gym',
      store,
      today: '2026-12-14',
      onBanner,
    });
    expect(mockPlaySound).toHaveBeenCalledWith('punchout_alarm');
    expect(mockVibrate).toHaveBeenCalledTimes(1);
    expect(onBanner).toHaveBeenCalledWith('Gym reminder');

    jest.clearAllMocks();

    handleForegroundNotification({
      kind: 'habit',
      habitId: 'h1',
      title: 'Code',
      store,
      today: '2026-12-14',
      onBanner,
    });
    expect(mockPlaySound).toHaveBeenCalledWith('confirm');
    expect(mockVibrate).not.toHaveBeenCalled();
  });

  test('does not play alarm if habit is already done today', () => {
    const store: Store = {
      habits: [makeHabit()],
      log: { '2026-12-14': { h1: { Squats: true } } },
      customExercises: {},
    };
    const onBanner = jest.fn();

    handleForegroundNotification({
      kind: 'alarm',
      habitId: 'h1',
      title: 'Gym',
      store,
      today: '2026-12-14',
      onBanner,
    });
    expect(mockPlaySound).not.toHaveBeenCalled();
    expect(mockVibrate).not.toHaveBeenCalled();
    expect(onBanner).not.toHaveBeenCalled();
  });

  test('vibration toggle silences alarm vibration', () => {
    feedback.configure({ sound: false, vibration: false });
    const store: Store = { habits: [makeHabit()], log: {}, customExercises: {} };
    const onBanner = jest.fn();

    handleForegroundNotification({
      kind: 'alarm',
      habitId: 'h1',
      title: 'Gym',
      store,
      today: '2026-12-14',
      onBanner,
    });
    expect(mockVibrate).not.toHaveBeenCalled();
  });
});
