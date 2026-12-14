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
  punchout_alarm: require('../../assets/sounds/punchout_alarm.wav') as number,
};

const POOL_SIZE: Record<SoundName, number> = {
  click: 3,
  'tick-on': 3,
  'tick-off': 3,
  confirm: 3,
  delete: 3,
  error: 3,
  'bill-print': 1,
  'bill-ding': 1,
  punchout_alarm: 1,
};

const MIN_SAME_SOUND_MS = 60;
const MAX_SOUNDS_PER_SEC = 8;
const MAX_PROBLEM_LOG = 20;

export interface AudioProblem {
  time: string;
  sound: SoundName | 'audio-mode';
  message: string;
}

let soundEnabled = true;
let currentVolume = 0.4;
let initialized = false;
let initPromise: Promise<void> | null = null;

const pools: Partial<Record<SoundName, (AudioPlayer | null)[]>> = {};
const poolCursors: Partial<Record<SoundName, number>> = {};
const lastPlayedBySound: Partial<Record<SoundName, number>> = {};
let recentPlayTimestamps: number[] = [];
const problemLog: AudioProblem[] = [];

function recordProblem(sound: SoundName | 'audio-mode', err: unknown): void {
  const message = err instanceof Error ? err.message : String(err);
  const time = new Date().toISOString().slice(11, 19);
  problemLog.push({ time, sound, message });
  if (problemLog.length > MAX_PROBLEM_LOG) {
    problemLog.splice(0, problemLog.length - MAX_PROBLEM_LOG);
  }
  console.warn(`[sound] (${sound}) ${message}`);
}

/** Return the last 20 audio problems recorded in memory. */
export function getAudioProblems(): readonly AudioProblem[] {
  return [...problemLog];
}

/** Clear the in-memory audio problem log (used in tests). */
export function clearAudioProblems(): void {
  problemLog.length = 0;
}

/** Return how many audio player instances are currently loaded across all pools. */
export function getLoadedPlayerCount(): number {
  let count = 0;
  for (const name of Object.keys(SOUND_SOURCES) as SoundName[]) {
    const pool = pools[name];
    if (!pool) continue;
    for (const p of pool) {
      if (p) count++;
    }
  }
  return count;
}

/** Update whether sound playback is enabled. */
export function setSoundEnabled(enabled: boolean): void {
  soundEnabled = enabled;
  if (!enabled) {
    stopAllSounds();
  }
}

/** Set playback volume (0.0 to 1.0) on all loaded players and future players. */
export function setSoundVolume(volume: number): void {
  const clamped = Math.max(0, Math.min(1, volume));
  currentVolume = clamped;
  for (const name of Object.keys(pools) as SoundName[]) {
    const pool = pools[name];
    if (!pool) continue;
    for (const player of pool) {
      if (!player) continue;
      try {
        player.volume = clamped;
      } catch {
        // Ignore volume assignment errors on disposed players.
      }
    }
  }
}

async function applyAudioMode(): Promise<void> {
  try {
    await setAudioModeAsync({
      playsInSilentMode: false,
      interruptionMode: 'mixWithOthers',
      shouldPlayInBackground: false,
    });
  } catch (err) {
    recordProblem('audio-mode', err);
  }
}

function createPlayerFor(name: SoundName): AudioPlayer | null {
  try {
    const player = createAudioPlayer(SOUND_SOURCES[name]);
    player.volume = currentVolume;
    return player;
  } catch (err) {
    recordProblem(name, err);
    return null;
  }
}

function isPlayerUsable(player: AudioPlayer | null | undefined): player is AudioPlayer {
  if (!player) return false;
  if (typeof player.play !== 'function' || typeof player.seekTo !== 'function') {
    return false;
  }
  const maybeLoaded = (player as { isLoaded?: unknown }).isLoaded;
  if (typeof maybeLoaded === 'boolean' && !maybeLoaded) {
    return false;
  }
  return true;
}

function ensurePoolsPopulated(): void {
  for (const name of Object.keys(SOUND_SOURCES) as SoundName[]) {
    const targetSize = POOL_SIZE[name];
    const pool = pools[name] ?? [];
    for (let i = 0; i < targetSize; i++) {
      if (!isPlayerUsable(pool[i])) {
        if (pool[i]) {
          try {
            pool[i]?.release();
          } catch {
            // Ignore release errors on stale player.
          }
        }
        pool[i] = createPlayerFor(name);
      }
    }
    pools[name] = pool;
    if (poolCursors[name] === undefined) {
      poolCursors[name] = 0;
    }
  }
}

/**
 * Configure audio mode (mix with other apps, respect silent mode, no background play)
 * and preload player pools once at startup. Safe to call multiple times.
 */
export async function initSound(): Promise<void> {
  if (initialized) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    await applyAudioMode();
    ensurePoolsPopulated();
    initialized = true;
  })().finally(() => {
    initPromise = null;
  });

  return initPromise;
}

/**
 * Re-apply audio mode and recreate any missing or released players when the app
 * returns to the foreground.
 */
export async function recoverSoundsOnForeground(): Promise<void> {
  await applyAudioMode();
  ensurePoolsPopulated();
  initialized = true;
}

function canPlayWithinRateLimit(name: SoundName, nowMs: number): boolean {
  const lastSame = lastPlayedBySound[name];
  if (lastSame !== undefined && nowMs - lastSame < MIN_SAME_SOUND_MS) {
    return false;
  }

  recentPlayTimestamps = recentPlayTimestamps.filter((ts) => nowMs - ts < 1000);
  if (recentPlayTimestamps.length >= MAX_SOUNDS_PER_SEC) {
    return false;
  }

  lastPlayedBySound[name] = nowMs;
  recentPlayTimestamps.push(nowMs);
  return true;
}

async function rewindAndPlay(player: AudioPlayer): Promise<void> {
  player.volume = currentVolume;
  await player.seekTo(0);
  player.play();
}

/** Play a preloaded sound from the beginning if Sound is enabled. Never throws. */
export async function playSound(name: SoundName, nowMs: number = Date.now()): Promise<void> {
  if (!soundEnabled) return;
  if (!canPlayWithinRateLimit(name, nowMs)) return;

  try {
    if (!initialized) {
      await initSound();
    }
    const pool = pools[name];
    if (!pool || pool.length === 0) return;

    const idx = (poolCursors[name] ?? 0) % pool.length;
    poolCursors[name] = (idx + 1) % pool.length;

    let player = pool[idx];
    if (!isPlayerUsable(player)) {
      player = createPlayerFor(name);
      pool[idx] = player;
    }
    if (!player) return;

    try {
      await rewindAndPlay(player);
    } catch (err) {
      recordProblem(name, err);
      try {
        player.release();
      } catch {
        // Ignore release errors during recovery.
      }
      const fresh = createPlayerFor(name);
      pool[idx] = fresh;
      if (!fresh) return;
      try {
        await rewindAndPlay(fresh);
      } catch (retryErr) {
        recordProblem(name, retryErr);
      }
    }
  } catch (err) {
    recordProblem(name, err);
  }
}

/** Stop all currently playing sounds immediately. Never throws. */
export function stopAllSounds(): void {
  for (const name of Object.keys(pools) as SoundName[]) {
    const pool = pools[name];
    if (!pool) continue;
    for (const player of pool) {
      if (!player) continue;
      try {
        player.pause();
        void Promise.resolve(player.seekTo(0)).catch(() => {});
      } catch (err) {
        recordProblem(name, err);
      }
    }
  }
}

/** Release all preloaded players (used for cleanup/tests). */
export function releaseAllSounds(): void {
  for (const name of Object.keys(pools) as SoundName[]) {
    const pool = pools[name];
    if (pool) {
      for (const player of pool) {
        if (!player) continue;
        try {
          player.release();
        } catch {
          // Ignore release errors during teardown.
        }
      }
    }
    delete pools[name];
    delete poolCursors[name];
    delete lastPlayedBySound[name];
  }
  recentPlayTimestamps = [];
  initialized = false;
  initPromise = null;
}
