import { PRINT_MS, PRINT_STEPS } from '../logic/bill';

export const SAMPLE_RATE = 44100;
export const MASTER_GAIN = 0.6;

export type OscillatorType = 'sine' | 'square' | 'sawtooth';

export type SoundName =
  | 'click'
  | 'tick-on'
  | 'tick-off'
  | 'confirm'
  | 'delete'
  | 'error'
  | 'bill-print'
  | 'bill-ding';

export const SOUND_NAMES: readonly SoundName[] = [
  'click',
  'tick-on',
  'tick-off',
  'confirm',
  'delete',
  'error',
  'bill-print',
  'bill-ding',
] as const;

/** Deterministic seeded PRNG (Mulberry32) so generated noise is identical across runs. */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleOscillator(type: OscillatorType, freq: number, timeSec: number): number {
  const phase = (freq * timeSec) % 1;
  switch (type) {
    case 'sine':
      return Math.sin(2 * Math.PI * freq * timeSec);
    case 'square':
      return phase < 0.5 ? 1 : -1;
    case 'sawtooth':
      return 2 * phase - 1;
  }
}

/**
 * Mix an oscillator tone into `buffer` starting at `startSec` with a linear
 * ramp from `gain` down to 0 over `durationSec`.
 */
export function addTone(
  buffer: Float64Array,
  freq: number,
  type: OscillatorType,
  durationSec: number,
  gain: number,
  startSec = 0,
  sampleRate = SAMPLE_RATE
): void {
  const startIdx = Math.round(startSec * sampleRate);
  const count = Math.round(durationSec * sampleRate);
  for (let i = 0; i < count; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= buffer.length) continue;
    const env = gain * (1 - i / count);
    const t = i / sampleRate;
    buffer[idx] += sampleOscillator(type, freq, t) * env;
  }
}

/**
 * Mix seeded white noise (amplitude 0.5, matching the original) into `buffer`
 * starting at `startSec` with a linear ramp from `gain` down to 0.
 */
export function addNoise(
  buffer: Float64Array,
  durationSec: number,
  gain: number,
  startSec = 0,
  rng: () => number = createSeededRng(0x50554e43),
  sampleRate = SAMPLE_RATE
): void {
  const startIdx = Math.round(startSec * sampleRate);
  const count = Math.round(durationSec * sampleRate);
  for (let i = 0; i < count; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= buffer.length) continue;
    const env = gain * (1 - i / count);
    const sample = (rng() * 2 - 1) * 0.5;
    buffer[idx] += sample * env;
  }
}

/**
 * Scale floating-point samples by `MASTER_GAIN`, prevent clipping,
 * and quantise to signed 16-bit mono PCM.
 */
export function toPcm16(buffer: Float64Array, masterGain = MASTER_GAIN): Int16Array {
  let maxAbs = 0;
  for (let i = 0; i < buffer.length; i++) {
    const v = Math.abs(buffer[i] * masterGain);
    if (v > maxAbs) maxAbs = v;
  }
  const scale = maxAbs > 1 ? masterGain / maxAbs : masterGain;

  const pcm = new Int16Array(buffer.length);
  for (let i = 0; i < buffer.length; i++) {
    const clamped = Math.max(-1, Math.min(1, buffer[i] * scale));
    pcm[i] = Math.round(clamped * 32767);
  }
  return pcm;
}

/** Wrap 16-bit mono PCM samples in a standard 44-byte RIFF/WAVE header. */
export function encodeWav(samples: Int16Array, sampleRate = SAMPLE_RATE): Uint8Array {
  const dataBytes = samples.length * 2;
  const out = new Uint8Array(44 + dataBytes);
  const view = new DataView(out.buffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      out[offset + i] = text.charCodeAt(i);
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM subchunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < samples.length; i++) {
    view.setInt16(44 + i * 2, samples[i], true);
  }

  return out;
}

function makeBuffer(totalDurationSec: number, sampleRate = SAMPLE_RATE): Float64Array {
  return new Float64Array(Math.ceil(totalDurationSec * sampleRate));
}

/** Synthesize the raw float buffer for a named Punchout sound. */
export function synthesizeBuffer(name: SoundName): Float64Array {
  switch (name) {
    case 'click': {
      const buf = makeBuffer(0.05);
      addTone(buf, 110, 'square', 0.05, 0.5);
      return buf;
    }
    case 'tick-on': {
      const buf = makeBuffer(0.18);
      addTone(buf, 660, 'sine', 0.12, 0.5, 0);
      addTone(buf, 990, 'sine', 0.12, 0.5, 0.06);
      return buf;
    }
    case 'tick-off': {
      const buf = makeBuffer(0.12);
      addTone(buf, 330, 'sine', 0.12, 0.4);
      return buf;
    }
    case 'confirm': {
      const buf = makeBuffer(0.24);
      addTone(buf, 520, 'sine', 0.15, 0.5, 0);
      addTone(buf, 780, 'sine', 0.15, 0.5, 0.09);
      return buf;
    }
    case 'delete': {
      const buf = makeBuffer(0.25);
      addTone(buf, 90, 'sawtooth', 0.25, 0.5);
      return buf;
    }
    case 'error': {
      const buf = makeBuffer(0.22);
      addTone(buf, 120, 'square', 0.15, 0.5, 0);
      addTone(buf, 90, 'square', 0.15, 0.5, 0.07);
      return buf;
    }
    case 'bill-ding': {
      const buf = makeBuffer(0.47);
      addTone(buf, 980, 'sine', 0.35, 0.5, 0);
      addTone(buf, 1175, 'sine', 0.35, 0.5, 0.12);
      return buf;
    }
    case 'bill-print': {
      const printSec = PRINT_MS / 1000;
      const stepSec = printSec / PRINT_STEPS;
      const totalSec = printSec + 0.47;
      const buf = makeBuffer(totalSec);
      const rng = createSeededRng(0x42494c4c);

      for (let step = 0; step < PRINT_STEPS; step++) {
        addNoise(buf, 0.04, 0.3, step * stepSec, rng);
      }

      addTone(buf, 980, 'sine', 0.35, 0.5, printSec);
      addTone(buf, 1175, 'sine', 0.35, 0.5, printSec + 0.12);
      addNoise(buf, 0.18, 0.35, printSec, rng);
      return buf;
    }
  }
}

/** Synthesize a named Punchout sound directly to WAV bytes. */
export function synthesizeWav(name: SoundName): Uint8Array {
  const pcm = toPcm16(synthesizeBuffer(name));
  return encodeWav(pcm);
}
