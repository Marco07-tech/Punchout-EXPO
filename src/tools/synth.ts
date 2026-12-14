import { PRINT_MS, PRINT_STEPS } from '../logic/bill';

export const SAMPLE_RATE = 44100;
export const MASTER_GAIN = 1.0;

export type OscillatorType = 'sine' | 'triangle';
export type BiquadType = 'lowpass' | 'highpass' | 'bandpass';

export type SoundName =
  | 'click'
  | 'tick-on'
  | 'tick-off'
  | 'confirm'
  | 'delete'
  | 'error'
  | 'bill-print'
  | 'bill-ding'
  | 'punchout_alarm';

export const SOUND_NAMES: readonly SoundName[] = [
  'click',
  'tick-on',
  'tick-off',
  'confirm',
  'delete',
  'error',
  'bill-print',
  'bill-ding',
  'punchout_alarm',
] as const;

export const UI_SOUND_NAMES: readonly SoundName[] = [
  'click',
  'tick-on',
  'tick-off',
  'confirm',
  'delete',
  'error',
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

function sampleOscillator(type: OscillatorType, phaseRad: number): number {
  if (type === 'sine') {
    return Math.sin(phaseRad);
  }
  const norm = ((phaseRad / (2 * Math.PI)) % 1 + 1) % 1;
  return 4 * Math.abs(norm - 0.5) - 1;
}

/** Fast attack (linear) + exponential decay envelope. */
function attackDecayEnv(
  t: number,
  durationSec: number,
  attackSec: number,
  decayTauSec: number
): number {
  if (t < 0 || t >= durationSec) return 0;
  const attack = attackSec > 0 && t < attackSec ? t / attackSec : 1;
  const decayT = Math.max(0, t - attackSec);
  const decay = Math.exp(-decayT / Math.max(1e-4, decayTauSec));
  // Smoothly taper the final 2 ms to zero to prevent end-of-buffer clicks.
  const tailSec = Math.min(0.002, durationSec * 0.2);
  const rem = durationSec - t;
  const tail = rem < tailSec ? rem / tailSec : 1;
  return attack * decay * tail;
}

/**
 * Mix a sine or triangle tone with an exponential frequency glide into `buffer`.
 */
export function addGlideTone(
  buffer: Float64Array,
  freqStart: number,
  freqEnd: number,
  type: OscillatorType,
  durationSec: number,
  gain: number,
  startSec = 0,
  attackSec = 0.003,
  decayTauSec = durationSec * 0.35,
  sampleRate = SAMPLE_RATE
): void {
  const startIdx = Math.round(startSec * sampleRate);
  const count = Math.round(durationSec * sampleRate);
  if (count <= 0) return;

  let phase = 0;
  const ratio = freqEnd / Math.max(1, freqStart);

  for (let i = 0; i < count; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= buffer.length) continue;
    const t = i / sampleRate;
    const frac = i / count;
    const freq = freqStart * Math.pow(ratio, frac);
    phase += (2 * Math.PI * freq) / sampleRate;
    const env = gain * attackDecayEnv(t, durationSec, attackSec, decayTauSec);
    buffer[idx] += sampleOscillator(type, phase) * env;
  }
}

/**
 * Simple biquad filter using Robert Bristow-Johnson's Audio EQ Cookbook formulas.
 */
export function applyBiquad(
  input: Float64Array,
  type: BiquadType,
  cutoffHz: number,
  q = 1.0,
  sampleRate = SAMPLE_RATE
): Float64Array {
  const out = new Float64Array(input.length);
  const omega = (2 * Math.PI * Math.max(20, Math.min(sampleRate * 0.45, cutoffHz))) / sampleRate;
  const sinW = Math.sin(omega);
  const cosW = Math.cos(omega);
  const alpha = sinW / (2 * Math.max(0.1, q));

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  const a0 = 1 + alpha;
  const a1 = -2 * cosW;
  const a2 = 1 - alpha;

  if (type === 'lowpass') {
    b0 = (1 - cosW) / 2;
    b1 = 1 - cosW;
    b2 = (1 - cosW) / 2;
  } else if (type === 'highpass') {
    b0 = (1 + cosW) / 2;
    b1 = -(1 + cosW);
    b2 = (1 + cosW) / 2;
  } else {
    // Constant-skirt-gain bandpass
    b0 = sinW / 2;
    b1 = 0;
    b2 = -sinW / 2;
  }

  const nb0 = b0 / a0;
  const nb1 = b1 / a0;
  const nb2 = b2 / a0;
  const na1 = a1 / a0;
  const na2 = a2 / a0;

  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;

  for (let i = 0; i < input.length; i++) {
    const x0 = input[i];
    const y0 = nb0 * x0 + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
    out[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }

  return out;
}

/** Generate a seeded white noise burst, biquad-filtered, with attack/decay envelope. */
function makeFilteredNoise(
  durationSec: number,
  filterType: BiquadType,
  cutoffHz: number,
  q: number,
  gain: number,
  attackSec: number,
  decayTauSec: number,
  rng: () => number,
  sampleRate = SAMPLE_RATE
): Float64Array {
  const count = Math.round(durationSec * sampleRate);
  const raw = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    raw[i] = rng() * 2 - 1;
  }
  const filtered = applyBiquad(raw, filterType, cutoffHz, q, sampleRate);
  for (let i = 0; i < count; i++) {
    const t = i / sampleRate;
    filtered[i] *= gain * attackDecayEnv(t, durationSec, attackSec, decayTauSec);
  }
  return filtered;
}

function mixInto(
  target: Float64Array,
  source: Float64Array,
  startSec = 0,
  sampleRate = SAMPLE_RATE
): void {
  const startIdx = Math.round(startSec * sampleRate);
  for (let i = 0; i < source.length; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= target.length) continue;
    target[idx] += source[i];
  }
}

function makeBuffer(totalDurationSec: number, sampleRate = SAMPLE_RATE): Float64Array {
  return new Float64Array(Math.ceil(totalDurationSec * sampleRate));
}

function measureActiveRms(buffer: Float64Array): number {
  let sumSq = 0;
  let count = 0;
  for (let i = 0; i < buffer.length; i++) {
    if (Math.abs(buffer[i]) > 0.005) {
      sumSq += buffer[i] * buffer[i];
      count++;
    }
  }
  return count > 0 ? Math.sqrt(sumSq / count) : 0;
}

/**
 * Post-process a synthesized buffer:
 * - Remove DC offset
 * - Normalize loudness (target active RMS for UI sounds, peak cap for all)
 * - Soft-limit via tanh
 * - Enforce peak <= 0.7
 * - Fade first and last 2 ms to zero
 */
function finalizeBuffer(
  buffer: Float64Array,
  targetActiveRms: number | null,
  maxPeak = 0.7,
  sampleRate = SAMPLE_RATE
): Float64Array {
  const out = new Float64Array(buffer.length);
  if (buffer.length === 0) return out;

  // High-pass at 260 Hz on the whole buffer? No, keep synthesis clean and just remove DC.
  let sum = 0;
  for (let i = 0; i < buffer.length; i++) {
    sum += buffer[i];
  }
  const mean = sum / buffer.length;
  for (let i = 0; i < buffer.length; i++) {
    out[i] = buffer[i] - mean;
  }

  if (targetActiveRms !== null) {
    const currentRms = measureActiveRms(out);
    if (currentRms > 1e-6) {
      const gain = targetActiveRms / currentRms;
      for (let i = 0; i < out.length; i++) {
        out[i] *= gain;
      }
    }
  }

  // Soft limiter (tanh)
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.tanh(out[i]);
  }

  // Enforce peak <= maxPeak
  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    const a = Math.abs(out[i]);
    if (a > peak) peak = a;
  }
  if (peak > maxPeak || (targetActiveRms === null && peak > 1e-6)) {
    const scale = (targetActiveRms === null ? maxPeak * 0.95 : maxPeak) / peak;
    if (scale < 1 || targetActiveRms === null) {
      for (let i = 0; i < out.length; i++) {
        out[i] *= scale;
      }
    }
  }

  // Fade first and last 2 ms (minimum 24 samples) so edges start and end at 0
  const fadeSamples = Math.min(Math.floor(out.length / 4), Math.max(24, Math.round(0.002 * sampleRate)));
  for (let i = 0; i < fadeSamples; i++) {
    const w = i / fadeSamples;
    out[i] *= w;
    out[out.length - 1 - i] *= w;
  }
  out[0] = 0;
  out[out.length - 1] = 0;

  return out;
}

function addStampThock(buf: Float64Array, startSec: number, rng: () => number): void {
  const thock = makeFilteredNoise(0.028, 'bandpass', 820, 1.8, 0.75, 0.002, 0.009, rng);
  mixInto(buf, thock, startSec);
  addGlideTone(buf, 360, 290, 'sine', 0.09, 0.5, startSec, 0.002, 0.03);
}

function addBellDing(buf: Float64Array, startSec: number): void {
  const partials: [number, number, number][] = [
    [1.0, 0.55, 0.22],
    [2.76, 0.22, 0.11],
    [5.4, 0.1, 0.055],
  ];
  for (const [ratio, gain, tau] of partials) {
    const freq = 1046 * ratio;
    addGlideTone(buf, freq, freq, 'sine', Math.min(0.65, tau * 3.2), gain, startSec, 0.002, tau);
  }
}

function addPaperTear(buf: Float64Array, startSec: number, rng: () => number): void {
  const count = Math.round(0.16 * SAMPLE_RATE);
  const raw = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    raw[i] = rng() * 2 - 1;
  }
  const hp = applyBiquad(raw, 'highpass', 2200, 0.8, SAMPLE_RATE);
  // Falling sweep emphasis via simple envelope + gentle lowpass blend
  const lp = applyBiquad(hp, 'lowpass', 5200, 0.7, SAMPLE_RATE);
  for (let i = 0; i < count; i++) {
    const t = i / SAMPLE_RATE;
    const env = 0.36 * attackDecayEnv(t, 0.16, 0.004, 0.055);
    lp[i] *= env;
  }
  mixInto(buf, lp, startSec);
}

/**
 * Scale floating-point samples by `masterGain`, prevent clipping,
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
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < samples.length; i++) {
    view.setInt16(44 + i * 2, samples[i], true);
  }

  return out;
}

/** Synthesize the raw float buffer for a named Punchout sound. */
export function synthesizeBuffer(name: SoundName): Float64Array {
  switch (name) {
    case 'click': {
      const rng = createSeededRng(0x434c4943);
      const buf = makeBuffer(0.025);
      addGlideTone(buf, 1800, 1650, 'sine', 0.02, 0.65, 0, 0.002, 0.007);
      const snap = makeFilteredNoise(0.012, 'bandpass', 2600, 1.8, 0.35, 0.001, 0.004, rng);
      mixInto(buf, snap, 0);
      return finalizeBuffer(buf, 0.18, 0.7);
    }
    case 'tick-on': {
      const rng = createSeededRng(0x5449434b);
      const buf = makeBuffer(0.12);
      addGlideTone(buf, 520, 880, 'sine', 0.07, 0.65, 0, 0.003, 0.032);
      const transient = makeFilteredNoise(0.018, 'bandpass', 2500, 2.0, 0.25, 0.002, 0.006, rng);
      mixInto(buf, transient, 0);
      addGlideTone(buf, 1320, 1320, 'sine', 0.075, 0.26, 0.045, 0.003, 0.035);
      return finalizeBuffer(buf, 0.18, 0.7);
    }
    case 'tick-off': {
      const buf = makeBuffer(0.085);
      addGlideTone(buf, 520, 330, 'sine', 0.08, 0.55, 0, 0.003, 0.03);
      return finalizeBuffer(buf, 0.145, 0.7);
    }
    case 'confirm': {
      const rng = createSeededRng(0x434f4e46);
      const buf = makeBuffer(0.24);
      addStampThock(buf, 0, rng);
      addGlideTone(buf, 990, 990, 'sine', 0.19, 0.45, 0.04, 0.003, 0.07);
      return finalizeBuffer(buf, 0.18, 0.7);
    }
    case 'delete': {
      const rng = createSeededRng(0x44454c45);
      const totalSec = 0.22;
      const count = Math.round(totalSec * SAMPLE_RATE);
      const raw = new Float64Array(count);
      for (let i = 0; i < count; i++) {
        raw[i] = rng() * 2 - 1;
      }
      // Keep energy above 250 Hz while sweeping low-pass from 5 kHz down to 900 Hz
      const hp = applyBiquad(raw, 'highpass', 320, 0.8, SAMPLE_RATE);
      const chunkSamples = Math.round(0.02 * SAMPLE_RATE);
      const buf = makeBuffer(totalSec);

      for (let start = 0; start < count; start += chunkSamples) {
        const end = Math.min(count, start + chunkSamples);
        const frac = start / count;
        const cutoff = 5000 * Math.pow(900 / 5000, frac);
        const slice = hp.subarray(start, end);
        const filtered = applyBiquad(slice, 'lowpass', cutoff, 0.9, SAMPLE_RATE);
        const flutter = 0.55 + rng() * 0.45;
        for (let i = 0; i < filtered.length; i++) {
          const t = (start + i) / SAMPLE_RATE;
          buf[start + i] = filtered[i] * flutter * attackDecayEnv(t, totalSec, 0.004, 0.085);
        }
      }
      return finalizeBuffer(buf, 0.18, 0.7);
    }
    case 'error': {
      const buf = makeBuffer(0.22);
      // Two soft triangle "bonks" (360 -> 280 Hz + quiet 2nd harmonic) above speaker floor
      addGlideTone(buf, 360, 280, 'triangle', 0.105, 0.6, 0, 0.004, 0.042);
      addGlideTone(buf, 720, 560, 'sine', 0.1, 0.18, 0, 0.004, 0.038);
      addGlideTone(buf, 340, 270, 'triangle', 0.11, 0.6, 0.09, 0.004, 0.044);
      addGlideTone(buf, 680, 540, 'sine', 0.105, 0.18, 0.09, 0.004, 0.04);
      return finalizeBuffer(buf, 0.18, 0.7);
    }
    case 'bill-ding': {
      const rng = createSeededRng(0x44494e47);
      const buf = makeBuffer(0.65);
      addStampThock(buf, 0, rng);
      addBellDing(buf, 0.01);
      addPaperTear(buf, 0.05, rng);
      return finalizeBuffer(buf, null, 0.7);
    }
    case 'bill-print': {
      const printSec = PRINT_MS / 1000;
      const stepSec = printSec / PRINT_STEPS;
      const totalSec = printSec + 0.65;
      const buf = makeBuffer(totalSec);
      const rng = createSeededRng(0x42494c4c);

      // Subtle paper-feed whirr bed (800-1200 Hz)
      const whirr = makeFilteredNoise(printSec, 'bandpass', 1000, 2.5, 0.06, 0.01, printSec * 0.8, rng);
      mixInto(buf, whirr, 0);

      // 40 thermal-printer ticks on the exact 48 ms grid
      for (let step = 0; step < PRINT_STEPS; step++) {
        const dur = 0.018 + rng() * 0.007;
        const ampVar = 0.7 + rng() * 0.6;
        const accent = step % 4 === 0 ? 1.25 : 1.0;
        const tick = makeFilteredNoise(dur, 'bandpass', 3200, 2.0, 0.42 * ampVar * accent, 0.002, 0.008, rng);
        mixInto(buf, tick, step * stepSec);
      }

      // End of print (1920 ms): stamp thock + bell ding + paper tear
      addStampThock(buf, printSec, rng);
      addBellDing(buf, printSec + 0.01);
      addPaperTear(buf, printSec + 0.05, rng);

      return finalizeBuffer(buf, null, 0.7);
    }
    case 'punchout_alarm': {
      // 4.0 s deterministic chime motif (659, 784, 1047 Hz) played twice,
      // with soft bell partials (all between 300 Hz and 6 kHz).
      const buf = makeBuffer(4.0);
      const addChimeNote = (freq: number, startSec: number, durSec: number, tauSec: number) => {
        addGlideTone(buf, freq, freq, 'sine', durSec, 0.55, startSec, 0.003, tauSec);
        addGlideTone(buf, freq, freq, 'triangle', durSec, 0.22, startSec, 0.003, tauSec * 0.75);
        addGlideTone(buf, freq * 2, freq * 2, 'sine', durSec * 0.7, 0.14, startSec, 0.003, tauSec * 0.45);
        addGlideTone(buf, freq * 3, freq * 3, 'sine', durSec * 0.5, 0.06, startSec, 0.003, tauSec * 0.3);
      };

      // First motif
      addChimeNote(659, 0.02, 0.45, 0.16);
      addChimeNote(784, 0.30, 0.45, 0.16);
      addChimeNote(1047, 0.58, 0.75, 0.28);

      // Second motif with final held note decaying out by 4.0 s
      addChimeNote(659, 1.50, 0.45, 0.16);
      addChimeNote(784, 1.78, 0.45, 0.16);
      addChimeNote(1047, 2.06, 1.90, 0.62);

      return finalizeBuffer(buf, null, 0.7);
    }
  }
}

/** Synthesize a named Punchout sound directly to WAV bytes. */
export function synthesizeWav(name: SoundName): Uint8Array {
  const pcm = toPcm16(synthesizeBuffer(name));
  return encodeWav(pcm);
}
