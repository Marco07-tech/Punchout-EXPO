import * as Haptics from 'expo-haptics';

const mockPlayers: Record<string, { play: jest.Mock; pause: jest.Mock; seekTo: jest.Mock; release: jest.Mock }> = {};
let playerIndex = 0;
const SOUND_ORDER = [
  'click',
  'tick-on',
  'tick-off',
  'confirm',
  'delete',
  'error',
  'bill-print',
  'bill-ding',
];

jest.mock('../../../assets/sounds/click.wav', () => 1);
jest.mock('../../../assets/sounds/tick-on.wav', () => 2);
jest.mock('../../../assets/sounds/tick-off.wav', () => 3);
jest.mock('../../../assets/sounds/confirm.wav', () => 4);
jest.mock('../../../assets/sounds/delete.wav', () => 5);
jest.mock('../../../assets/sounds/error.wav', () => 6);
jest.mock('../../../assets/sounds/bill-print.wav', () => 7);
jest.mock('../../../assets/sounds/bill-ding.wav', () => 8);

jest.mock('expo-audio', () => ({
  setAudioModeAsync: jest.fn().mockResolvedValue(undefined),
  createAudioPlayer: jest.fn(() => {
    const name = SOUND_ORDER[playerIndex++] ?? `extra-${playerIndex}`;
    const p = {
      play: jest.fn(),
      pause: jest.fn(),
      seekTo: jest.fn().mockResolvedValue(undefined),
      release: jest.fn(),
    };
    mockPlayers[name] = p;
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

describe('central feedback module', () => {
  beforeAll(async () => {
    await initSound();
  });

  afterAll(() => {
    releaseAllSounds();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    feedback.configure({ sound: true, vibration: true });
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

    for (const p of Object.values(mockPlayers)) {
      expect(p.play).not.toHaveBeenCalled();
    }
    expect(Haptics.impactAsync).toHaveBeenCalled();
    expect(Haptics.notificationAsync).toHaveBeenCalled();
  });

  test('with vibration disabled, no haptics fire while sounds still play', async () => {
    feedback.configure({ sound: true, vibration: false });

    feedback.click();
    await Promise.resolve();
    expect(mockPlayers.click.seekTo).toHaveBeenCalledWith(0);
    expect(mockPlayers.click.play).toHaveBeenCalled();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });

  test('each event triggers the expected sound and haptic', async () => {
    feedback.click();
    await Promise.resolve();
    expect(mockPlayers.click.play).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);

    jest.clearAllMocks();
    feedback.tick(true);
    await Promise.resolve();
    expect(mockPlayers['tick-on'].play).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Medium);

    jest.clearAllMocks();
    feedback.tick(false);
    await Promise.resolve();
    expect(mockPlayers['tick-off'].play).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Medium);

    jest.clearAllMocks();
    feedback.confirm();
    await Promise.resolve();
    expect(mockPlayers.confirm.play).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);

    jest.clearAllMocks();
    feedback.remove();
    await Promise.resolve();
    expect(mockPlayers.delete.play).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Heavy);

    jest.clearAllMocks();
    feedback.error();
    await Promise.resolve();
    expect(mockPlayers.error.play).toHaveBeenCalledTimes(1);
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
    expect(mockPlayers.confirm.play).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Medium);
  });
});
