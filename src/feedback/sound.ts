import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

import type { SoundName } from '../tools/synth';

const SOUND_SOURCES: Record<SoundName, number> = {
  click: require('../../assets/sounds/click.wav') as number,
  'tick-on': require('../../assets/sounds/tick-on.wav') as number,
  'tick-off': require('../../assets/sounds/tick-off.wav') as number,
  confirm: require('../../assets/sounds/confirm.wav') as number,
  delete: require('../../assets/sounds/delete.wav') as number,
  error: require('../../assets/sounds/error.wav') as number,
  'bill-print': require('../../assets/sounds/bill-print.wav') as number,
  'bill-ding': require('../../assets/sounds/bill-ding.wav') as number,
};

let soundEnabled = true;
let initialized = false;
const players: Partial<Record<SoundName, AudioPlayer>> = {};

/** Update whether sound playback is enabled. */
export function setSoundEnabled(enabled: boolean): void {
  soundEnabled = enabled;
  if (!enabled) {
    stopAllSounds();
  }
}

/**
 * Configure audio mode (mix with other apps, respect silent mode) and
 * preload all sound players once. Safe to call multiple times.
 */
export async function initSound(): Promise<void> {
  if (initialized) return;
  initialized = true;

  try {
    await setAudioModeAsync({
      playsInSilentMode: false,
      interruptionMode: 'mixWithOthers',
    });
  } catch (err) {
    console.warn('[sound] Failed to set audio mode:', err);
  }

  (Object.keys(SOUND_SOURCES) as SoundName[]).forEach((name) => {
    try {
      if (!players[name]) {
        players[name] = createAudioPlayer(SOUND_SOURCES[name]);
      }
    } catch (err) {
      console.warn(`[sound] Failed to preload ${name}:`, err);
    }
  });
}

/** Play a preloaded sound from the beginning if Sound is enabled. Never throws. */
export async function playSound(name: SoundName): Promise<void> {
  if (!soundEnabled) return;

  try {
    if (!initialized) {
      await initSound();
    }
    const player = players[name];
    if (!player) return;

    await player.seekTo(0);
    player.play();
  } catch (err) {
    console.warn(`[sound] Failed to play ${name}:`, err);
  }
}

/** Stop all currently playing sounds immediately. Never throws. */
export function stopAllSounds(): void {
  (Object.keys(players) as SoundName[]).forEach((name) => {
    const player = players[name];
    if (!player) return;
    try {
      player.pause();
      void Promise.resolve(player.seekTo(0)).catch(() => {});
    } catch (err) {
      console.warn(`[sound] Failed to stop ${name}:`, err);
    }
  });
}

/** Release all preloaded players (used for cleanup/tests). */
export function releaseAllSounds(): void {
  (Object.keys(players) as SoundName[]).forEach((name) => {
    const player = players[name];
    if (!player) return;
    try {
      player.release();
    } catch {
      // Ignore release errors during teardown.
    }
    delete players[name];
  });
  initialized = false;
}
