import { energyBelowHz, measureSignal } from '../spectrum';

describe('spectrum helper', () => {
  test('pure 100 Hz sine has ~100% energy below 250 Hz', () => {
    const sr = 44100;
    const samples = new Float64Array(4096);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = Math.sin((2 * Math.PI * 100 * i) / sr);
    }
    expect(energyBelowHz(samples, sr, 250)).toBeGreaterThan(95);
  });

  test('pure 1000 Hz sine has ~0% energy below 250 Hz', () => {
    const sr = 44100;
    const samples = new Float64Array(4096);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = Math.sin((2 * Math.PI * 1000 * i) / sr);
    }
    expect(energyBelowHz(samples, sr, 250)).toBeLessThan(2);
  });

  test('measureSignal computes peak, rms, and dcOffset accurately', () => {
    const sr = 44100;
    const samples = new Float64Array(4096);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = 0.5 * Math.sin((2 * Math.PI * 800 * i) / sr);
    }
    const stats = measureSignal(samples, sr, 250);
    expect(stats.peak).toBeCloseTo(0.5, 2);
    expect(stats.rms).toBeCloseTo(0.5 / Math.SQRT2, 2);
    expect(Math.abs(stats.dcOffset)).toBeLessThan(0.01);
  });
});
