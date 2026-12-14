import { PRINT_MS, PRINT_STEPS } from '../../logic/bill';
import { decodeWav, measureSignal } from '../spectrum';
import {
  MASTER_GAIN,
  SAMPLE_RATE,
  SOUND_NAMES,
  UI_SOUND_NAMES,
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

    expect(wav1).toEqual(wav2);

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

    const { samples } = decodeWav(wav1);
    const stats = measureSignal(samples, sampleRate, 250);

    // Peak <= 0.7, no DC offset, edges near zero
    expect(stats.peak).toBeGreaterThan(0.1);
    expect(stats.peak).toBeLessThanOrEqual(0.7);
    expect(Math.abs(stats.dcOffset)).toBeLessThan(0.001);
    expect(Math.abs(samples[0])).toBeLessThan(0.001);
    expect(Math.abs(samples[samples.length - 1])).toBeLessThan(0.001);

    // At least 90% of energy above 250 Hz so phone speakers reproduce it clearly
    expect(stats.energyAbovePercent).toBeGreaterThanOrEqual(90);
  });

  test('UI sounds have active RMS within 3 dB of each other', () => {
    const rmsValues = UI_SOUND_NAMES.map((name) => {
      const { sampleRate, samples } = decodeWav(synthesizeWav(name));
      return measureSignal(samples, sampleRate, 250).activeRms;
    });
    const maxRms = Math.max(...rmsValues);
    const minRms = Math.min(...rmsValues);
    const diffDb = 20 * Math.log10(maxRms / minRms);
    expect(diffDb).toBeLessThanOrEqual(3);
  });

  test('durations match expected sound lengths', () => {
    const expectedSec: Record<(typeof SOUND_NAMES)[number], number> = {
      click: 0.025,
      'tick-on': 0.12,
      'tick-off': 0.085,
      confirm: 0.24,
      delete: 0.22,
      error: 0.22,
      'bill-ding': 0.65,
      'bill-print': PRINT_MS / 1000 + 0.65,
      punchout_alarm: 4.0,
    };

    for (const name of SOUND_NAMES) {
      const wav = synthesizeWav(name);
      const dataBytes = new DataView(wav.buffer).getUint32(40, true);
      const durationSec = dataBytes / 2 / SAMPLE_RATE;
      expect(durationSec).toBeCloseTo(expectedSec[name], 3);
      if (name === 'punchout_alarm') {
        expect(durationSec).toBeGreaterThanOrEqual(3.5);
        expect(durationSec).toBeLessThanOrEqual(4.5);
      }
    }
  });

  test('toPcm16 scales down instead of clipping when summed signals exceed 1.0', () => {
    const hot = new Float64Array([3.0, -3.0, 1.5]);
    const pcm = toPcm16(hot, MASTER_GAIN);
    expect(pcm[0]).toBeLessThanOrEqual(32767);
    expect(pcm[1]).toBeGreaterThanOrEqual(-32767);
    expect(pcm[0]).toBeGreaterThan(pcm[2]);
  });

  test('bill-print has 40 tick bursts on the 48 ms grid and ding at 1920 ms', () => {
    const buf = synthesizeBuffer('bill-print');
    const stepSec = PRINT_MS / 1000 / PRINT_STEPS;
    const burstSamples = Math.round(0.016 * SAMPLE_RATE);

    const rms = (start: number, end: number) => {
      let sum = 0;
      const count = Math.max(1, end - start);
      for (let i = start; i < end; i++) {
        sum += buf[i] * buf[i];
      }
      return Math.sqrt(sum / count);
    };

    for (const step of [0, 10, 19, 30, 39]) {
      const burstStart = Math.round(step * stepSec * SAMPLE_RATE);
      const burstRms = rms(burstStart, burstStart + burstSamples);
      expect(burstRms).toBeGreaterThan(0.04);
      if (step < 39) {
        const gapRms = rms(burstStart + Math.round(0.028 * SAMPLE_RATE), burstStart + Math.round(0.044 * SAMPLE_RATE));
        expect(burstRms).toBeGreaterThan(gapRms * 1.5);
      }
    }

    const dingStart = Math.round((PRINT_MS / 1000) * SAMPLE_RATE);
    const dingRms = rms(dingStart, dingStart + Math.round(0.2 * SAMPLE_RATE));
    expect(dingRms).toBeGreaterThan(0.1);
  });
});
