const mockPool: {
  play: jest.Mock;
  pause: jest.Mock;
  seekTo: jest.Mock;
  release: jest.Mock;
  volume: number;
  isLoaded: boolean;
}[] = [];

jest.mock('../../../assets/sounds/click.wav', () => 1);
jest.mock('../../../assets/sounds/tick-on.wav', () => 2);
jest.mock('../../../assets/sounds/tick-off.wav', () => 3);
jest.mock('../../../assets/sounds/confirm.wav', () => 4);
jest.mock('../../../assets/sounds/delete.wav', () => 5);
jest.mock('../../../assets/sounds/error.wav', () => 6);
jest.mock('../../../assets/sounds/bill-print.wav', () => 7);
jest.mock('../../../assets/sounds/bill-ding.wav', () => 8);
jest.mock('../../../assets/sounds/punchout_alarm.wav', () => 9);

const createdBySource: Record<number, typeof mockPool> = {};

jest.mock('expo-audio', () => ({
  setAudioModeAsync: jest.fn().mockResolvedValue(undefined),
  createAudioPlayer: jest.fn((source: number) => {
    const player = {
      play: jest.fn(),
      pause: jest.fn(),
      seekTo: jest.fn().mockResolvedValue(undefined),
      release: jest.fn(),
      volume: 1,
      isLoaded: true,
    };
    mockPool.push(player);
    if (!createdBySource[source]) createdBySource[source] = [];
    createdBySource[source].push(player);
    return player;
  }),
}));

import { setAudioModeAsync } from 'expo-audio';
import {
  clearAudioProblems,
  getAudioProblems,
  getLoadedPlayerCount,
  initSound,
  playSound,
  recoverSoundsOnForeground,
  releaseAllSounds,
  setSoundEnabled,
  setSoundVolume,
} from '../sound';

describe('sound playback reliability', () => {
  beforeEach(async () => {
    releaseAllSounds();
    clearAudioProblems();
    mockPool.length = 0;
    for (const k of Object.keys(createdBySource)) {
      delete createdBySource[Number(k)];
    }
    jest.clearAllMocks();
    setSoundEnabled(true);
    setSoundVolume(0.4);
    await initSound();
  });

  afterAll(() => {
    releaseAllSounds();
  });

  test('preloads 3 players per short sound and 1 per bill/alarm sound (21 total)', () => {
    expect(getLoadedPlayerCount()).toBe(21);
    expect(createdBySource[2]).toHaveLength(3); // tick-on
    expect(createdBySource[7]).toHaveLength(1); // bill-print
    expect(createdBySource[8]).toHaveLength(1); // bill-ding
  });

  test('rapid triggers use different pool players round-robin', async () => {
    const tickPlayers = createdBySource[2];
    await playSound('tick-on', 1000);
    await playSound('tick-on', 1070);
    await playSound('tick-on', 1140);

    expect(tickPlayers[0].play).toHaveBeenCalledTimes(1);
    expect(tickPlayers[1].play).toHaveBeenCalledTimes(1);
    expect(tickPlayers[2].play).toHaveBeenCalledTimes(1);
  });

  test('failed play recreates the player and retries once without throwing', async () => {
    const tickPlayers = createdBySource[2];
    tickPlayers[0].play.mockImplementationOnce(() => {
      throw new Error('native player dead');
    });

    await expect(playSound('tick-on', 2000)).resolves.toBeUndefined();

    expect(tickPlayers[0].release).toHaveBeenCalledTimes(1);
    expect(createdBySource[2]).toHaveLength(4);
    expect(createdBySource[2][3].seekTo).toHaveBeenCalledWith(0);
    expect(createdBySource[2][3].play).toHaveBeenCalledTimes(1);
    expect(getAudioProblems().length).toBe(1);
    expect(getAudioProblems()[0].sound).toBe('tick-on');
  });

  test('rate limits hold: same sound < 60 ms ignored, > 8 sounds/sec ignored', async () => {
    const tickPlayers = createdBySource[2];
    await playSound('tick-on', 3000);
    await playSound('tick-on', 3030); // < 60ms -> ignored
    expect(tickPlayers[0].play).toHaveBeenCalledTimes(1);
    expect(tickPlayers[1].play).toHaveBeenCalledTimes(0);

    // Trigger 8 different/spaced sounds within 1 second starting at 5000ms
    await playSound('click', 5000);
    await playSound('tick-on', 5010);
    await playSound('tick-off', 5020);
    await playSound('confirm', 5030);
    await playSound('delete', 5040);
    await playSound('error', 5050);
    await playSound('bill-ding', 5060);
    await playSound('click', 5070); // 8th in [5000..5070]
    await playSound('tick-on', 5080); // 9th within 1000ms -> ignored!

    expect(tickPlayers[1].play).toHaveBeenCalledTimes(1); // from 5010
    expect(tickPlayers[2].play).toHaveBeenCalledTimes(0); // 5080 was dropped
  });

  test('nothing plays when Sound is off', async () => {
    setSoundEnabled(false);
    await playSound('confirm', 6000);
    for (const p of mockPool) {
      expect(p.play).not.toHaveBeenCalled();
    }
  });

  test('released player is recreated on foreground and audio mode is re-applied', async () => {
    const confirmPlayers = createdBySource[4];
    confirmPlayers[0].isLoaded = false;

    await recoverSoundsOnForeground();

    expect(setAudioModeAsync).toHaveBeenCalledTimes(2);
    expect(confirmPlayers[0].release).toHaveBeenCalledTimes(1);
    expect(createdBySource[4]).toHaveLength(4);
    expect(getLoadedPlayerCount()).toBe(21);
  });

  test('setSoundVolume updates volume on all loaded players', () => {
    setSoundVolume(1.0);
    for (const p of mockPool) {
      expect(p.volume).toBe(1.0);
    }
  });
});
