import { PRINT_MS, PRINT_STEPS } from '../../logic/bill';
import {
  MASTER_GAIN,
  SAMPLE_RATE,
  SOUND_NAMES,
  synthesizeBuffer,
  synthesizeWav,
  toPcm16,
} from '../synth';

function readAscii(bytes: Uint8Array, start: number, len: number): string {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += String.fromCharCode(bytes[start + i]);
  }
  return out;
}

describe('sound synthesizer', () => {
  test.each(SOUND_NAMES)('%s produces a valid, non-clipping, deterministic WAV', (name) => {
    const wav1 = synthesizeWav(name);
    const wav2 = synthesizeWav(name);

    // Deterministic bytes
    expect(wav1).toEqual(wav2);

    // Valid RIFF/WAVE header
    expect(readAscii(wav1, 0, 4)).toBe('RIFF');
    expect(readAscii(wav1, 8, 4)).toBe('WAVE');
    expect(readAscii(wav1, 12, 4)).toBe('fmt ');
    expect(readAscii(wav1, 36, 4)).toBe('data');

    const view = new DataView(wav1.buffer);
    const chunkSize = view.getUint32(4, true);
    const audioFormat = view.getUint16(20, true);
    const channels = view.getUint16(22, true);
    const sampleRate = view.getUint32(24, true);
    const bitsPerSample = view.getUint16(34, true);
    const dataBytes = view.getUint32(40, true);

    expect(chunkSize).toBe(36 + dataBytes);
    expect(wav1.byteLength).toBe(44 + dataBytes);
    expect(audioFormat).toBe(1);
    expect(channels).toBe(1);
    expect(sampleRate).toBe(SAMPLE_RATE);
    expect(bitsPerSample).toBe(16);

    // Peak stays at or below full scale (32767)
    let maxAbs = 0;
    for (let offset = 44; offset < wav1.byteLength; offset += 2) {
      const s = Math.abs(view.getInt16(offset, true));
      if (s > maxAbs) maxAbs = s;
    }
    expect(maxAbs).toBeGreaterThan(0);
    expect(maxAbs).toBeLessThanOrEqual(32767);
  });

  test('durations match expected sound lengths', () => {
    const expectedSec: Record<(typeof SOUND_NAMES)[number], number> = {
      click: 0.05,
      'tick-on': 0.18,
      'tick-off': 0.12,
      confirm: 0.24,
      delete: 0.25,
      error: 0.22,
      'bill-ding': 0.47,
      'bill-print': PRINT_MS / 1000 + 0.47,
    };

    for (const name of SOUND_NAMES) {
      const wav = synthesizeWav(name);
      const dataBytes = new DataView(wav.buffer).getUint32(40, true);
      const durationSec = dataBytes / 2 / SAMPLE_RATE;
      expect(durationSec).toBeCloseTo(expectedSec[name], 3);
    }
  });

  test('toPcm16 scales down instead of clipping when summed signals exceed 1.0', () => {
    const hot = new Float64Array([3.0, -3.0, 1.5]);
    const pcm = toPcm16(hot, MASTER_GAIN);
    expect(pcm[0]).toBeLessThanOrEqual(32767);
    expect(pcm[1]).toBeGreaterThanOrEqual(-32767);
    expect(pcm[0]).toBeGreaterThan(pcm[2]);
  });

  test('bill-print has energy in burst windows and ding, and near silence in gaps', () => {
    const buf = synthesizeBuffer('bill-print');
    const stepSec = PRINT_MS / 1000 / PRINT_STEPS;
    const burstSamples = Math.round(0.04 * SAMPLE_RATE);

    const rms = (start: number, end: number) => {
      let sum = 0;
      const count = Math.max(1, end - start);
      for (let i = start; i < end; i++) {
        sum += buf[i] * buf[i];
      }
      return Math.sqrt(sum / count);
    };

    // Check first, middle, and last burst vs the 8 ms gap after each burst
    for (const step of [0, 19, 38]) {
      const burstStart = Math.round(step * stepSec * SAMPLE_RATE);
      const nextBurstStart = Math.round((step + 1) * stepSec * SAMPLE_RATE);
      const burstRms = rms(burstStart, burstStart + burstSamples - 10);
      const gapRms = rms(burstStart + burstSamples + 10, nextBurstStart - 5);
      expect(burstRms).toBeGreaterThan(0.02);
      expect(gapRms).toBeLessThan(1e-9);
    }

    // Check ding + tear energy at PRINT_MS
    const dingStart = Math.round((PRINT_MS / 1000) * SAMPLE_RATE);
    const dingRms = rms(dingStart, dingStart + Math.round(0.2 * SAMPLE_RATE));
    expect(dingRms).toBeGreaterThan(0.1);
  });
});
