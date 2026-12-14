import * as Haptics from 'expo-haptics';

const playersBySource: Record<number, { play: jest.Mock; pause: jest.Mock; seekTo: jest.Mock; release: jest.Mock; volume: number }[]> = {};
const SOURCE_BY_NAME: Record<string, number> = {
  click: 1,
  'tick-on': 2,
  'tick-off': 3,
  confirm: 4,
  delete: 5,
  error: 6,
  'bill-print': 7,
  'bill-ding': 8,
  punchout_alarm: 9,
};

jest.mock('react-native', () => ({
  Platform: { OS: 'android', Version: 34 },
  Linking: { openSettings: jest.fn() },
  Vibration: { vibrate: jest.fn() },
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

jest.mock('../../../assets/sounds/click.wav', () => 1);
jest.mock('../../../assets/sounds/tick-on.wav', () => 2);
jest.mock('../../../assets/sounds/tick-off.wav', () => 3);
jest.mock('../../../assets/sounds/confirm.wav', () => 4);
jest.mock('../../../assets/sounds/delete.wav', () => 5);
jest.mock('../../../assets/sounds/error.wav', () => 6);
jest.mock('../../../assets/sounds/bill-print.wav', () => 7);
jest.mock('../../../assets/sounds/bill-ding.wav', () => 8);
jest.mock('../../../assets/sounds/punchout_alarm.wav', () => 9);

jest.mock('expo-audio', () => ({
  setAudioModeAsync: jest.fn().mockResolvedValue(undefined),
  createAudioPlayer: jest.fn((source: number) => {
    const p = {
      play: jest.fn(),
      pause: jest.fn(),
      seekTo: jest.fn().mockResolvedValue(undefined),
      release: jest.fn(),
      volume: 1,
    };
    if (!playersBySource[source]) playersBySource[source] = [];
    playersBySource[source].push(p);
    return p;
  }),
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn().mockResolvedValue(undefined),
  notificationAsync: jest.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: {
    Light: 'light',
    Medium: 'medium',
    Heavy: 'heavy',
  },
  NotificationFeedbackType: {
    Success: 'success',
    Warning: 'warning',
    Error: 'error',
  },
}));

import * as feedback from '../feedback';
import { initSound, releaseAllSounds } from '../sound';

function totalPlays(name: string): number {
  const list = playersBySource[SOURCE_BY_NAME[name]] ?? [];
  return list.reduce((sum, p) => sum + p.play.mock.calls.length, 0);
}

function totalSeeks(name: string): number {
  const list = playersBySource[SOURCE_BY_NAME[name]] ?? [];
  return list.reduce((sum, p) => sum + p.seekTo.mock.calls.length, 0);
}

describe('central feedback module', () => {
  beforeAll(async () => {
    await initSound();
  });

  afterAll(() => {
    releaseAllSounds();
  });

  let fakeNow = 10_000;

  beforeEach(async () => {
    releaseAllSounds();
    for (const k of Object.keys(playersBySource)) {
      delete playersBySource[Number(k)];
    }
    jest.clearAllMocks();
    fakeNow = 10_000;
    jest.spyOn(Date, 'now').mockImplementation(() => {
      fakeNow += 100;
      return fakeNow;
    });
    await initSound();
    feedback.configure({ sound: true, vibration: true });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('with sound disabled, nothing plays while haptics still fire', async () => {
    feedback.configure({ sound: false, vibration: true });

    feedback.click();
    feedback.tick(true);
    feedback.confirm();
    feedback.remove();
    feedback.error();
    feedback.reminderFired();

    await Promise.resolve();

    for (const list of Object.values(playersBySource)) {
      for (const p of list) {
        expect(p.play).not.toHaveBeenCalled();
      }
    }
    expect(Haptics.impactAsync).toHaveBeenCalled();
    expect(Haptics.notificationAsync).toHaveBeenCalled();
  });

  test('with vibration disabled, no haptics fire while sounds still play', async () => {
    feedback.configure({ sound: true, vibration: false });

    feedback.click();
    await Promise.resolve();
    expect(totalSeeks('click')).toBeGreaterThan(0);
    expect(totalPlays('click')).toBe(1);
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });

  test('each event triggers the expected sound and haptic', async () => {
    feedback.click();
    await Promise.resolve();
    expect(totalPlays('click')).toBe(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);

    jest.clearAllMocks();
    feedback.tick(true);
    await Promise.resolve();
    expect(totalPlays('tick-on')).toBe(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Medium);

    jest.clearAllMocks();
    feedback.tick(false);
    await Promise.resolve();
    expect(totalPlays('tick-off')).toBe(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Medium);

    jest.clearAllMocks();
    feedback.confirm();
    await Promise.resolve();
    expect(totalPlays('confirm')).toBe(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);

    jest.clearAllMocks();
    feedback.remove();
    await Promise.resolve();
    expect(totalPlays('delete')).toBe(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Heavy);

    jest.clearAllMocks();
    feedback.error();
    await Promise.resolve();
    expect(totalPlays('error')).toBe(1);
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(
      Haptics.NotificationFeedbackType.Error
    );

    jest.clearAllMocks();
    feedback.dayComplete();
    await Promise.resolve();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(
      Haptics.NotificationFeedbackType.Success
    );

    jest.clearAllMocks();
    feedback.reminderFired();
    await Promise.resolve();
    expect(totalPlays('confirm')).toBe(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Medium);
  });
});
