/**
 * Spectrum and loudness measurement helpers for synthesized WAV assets.
 */

export interface SignalStats {
  peak: number;
  rms: number;
  activeRms: number;
  energyBelowPercent: number;
  energyAbovePercent: number;
  dcOffset: number;
}

/** Decode a 16-bit mono PCM WAV buffer into normalized [-1, 1] Float64 samples. */
export function decodeWav(bytes: Uint8Array): { sampleRate: number; samples: Float64Array } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sampleRate = view.getUint32(24, true);
  const dataBytes = view.getUint32(40, true);
  const count = Math.floor(dataBytes / 2);
  const samples = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    samples[i] = view.getInt16(44 + i * 2, true) / 32768;
  }
  return { sampleRate, samples };
}

/** In-place iterative radix-2 Cooley-Tukey FFT. `re` and `im` must have power-of-2 length. */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      const half = len >> 1;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextWRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nextWRe;
      }
    }
  }
}

/**
 * Compute the percentage of AC spectral energy below `cutoffHz` (0..100).
 * Uses a zero-padded radix-2 FFT.
 */
export function energyBelowHz(
  samples: Float64Array,
  sampleRate: number,
  cutoffHz: number
): number {
  if (samples.length === 0 || sampleRate <= 0) return 0;

  let n = 1;
  while (n < samples.length) {
    n <<= 1;
  }

  const re = new Float64Array(n);
  const im = new Float64Array(n);
  re.set(samples);

  fft(re, im);

  const half = n >> 1;
  let totalEnergy = 0;
  let belowEnergy = 0;

  // Skip bin 0 (DC) so pure AC frequency distribution is measured.
  for (let bin = 1; bin <= half; bin++) {
    const power = re[bin] * re[bin] + im[bin] * im[bin];
    totalEnergy += power;
    const freq = (bin * sampleRate) / n;
    if (freq < cutoffHz) {
      belowEnergy += power;
    }
  }

  if (totalEnergy === 0) return 0;
  return (belowEnergy / totalEnergy) * 100;
}

/** Measure peak, RMS, active RMS, DC offset, and energy split around `cutoffHz`. */
export function measureSignal(
  samples: Float64Array,
  sampleRate: number,
  cutoffHz = 250
): SignalStats {
  if (samples.length === 0) {
    return {
      peak: 0,
      rms: 0,
      activeRms: 0,
      energyBelowPercent: 0,
      energyAbovePercent: 0,
      dcOffset: 0,
    };
  }

  let peak = 0;
  let sum = 0;
  let sumSq = 0;
  let activeSumSq = 0;
  let activeCount = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const abs = Math.abs(s);
    if (abs > peak) peak = abs;
    sum += s;
    sumSq += s * s;
    if (abs > 0.005) {
      activeSumSq += s * s;
      activeCount++;
    }
  }

  const rms = Math.sqrt(sumSq / samples.length);
  const activeRms = activeCount > 0 ? Math.sqrt(activeSumSq / activeCount) : 0;
  const dcOffset = sum / samples.length;
  const energyBelowPercent = energyBelowHz(samples, sampleRate, cutoffHz);
  const energyAbovePercent = 100 - energyBelowPercent;

  return {
    peak,
    rms,
    activeRms,
    energyBelowPercent,
    energyAbovePercent,
    dcOffset,
  };
}
