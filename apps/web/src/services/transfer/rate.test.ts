import { describe, expect, it } from 'vitest';
import { RateEstimator } from './rate';

describe('RateEstimator', () => {
  it('reports nothing until it has two usable samples', () => {
    const rate = new RateEstimator();
    rate.update(0, 0);
    expect(rate.bytesPerSecond).toBe(0);
    expect(rate.etaSeconds(1000)).toBeNull();
  });

  it('measures a steady rate', () => {
    const rate = new RateEstimator();
    // 1 MB/s for two seconds.
    for (let t = 0; t <= 2000; t += 100) rate.update((1_000_000 * t) / 1000, t);

    expect(rate.bytesPerSecond).toBeGreaterThan(800_000);
    expect(rate.bytesPerSecond).toBeLessThan(1_200_000);
  });

  it('tracks a speed-up instead of staying anchored to the slow start', () => {
    const rate = new RateEstimator();

    // 100 KB/s for 5s...
    let bytes = 0;
    for (let t = 0; t <= 5000; t += 100) {
      bytes = (100_000 * t) / 1000;
      rate.update(bytes, t);
    }
    const slow = rate.bytesPerSecond;

    // ...then 5 MB/s for 8s, long enough to flush the 5s window.
    for (let t = 5100; t <= 13_000; t += 100) {
      bytes += 5_000_000 / 10;
      rate.update(bytes, t);
    }

    expect(slow).toBeLessThan(200_000);
    expect(rate.bytesPerSecond).toBeGreaterThan(slow * 5);
  });

  it('derives an ETA from the current rate', () => {
    const rate = new RateEstimator();
    for (let t = 0; t <= 2000; t += 100) rate.update((1_000_000 * t) / 1000, t);

    // 2 MB done of 10 MB at ~1 MB/s → roughly 8 seconds.
    const eta = rate.etaSeconds(10_000_000);
    expect(eta).not.toBeNull();
    expect(eta!).toBeGreaterThan(5);
    expect(eta!).toBeLessThan(12);
  });

  it('returns zero once everything has arrived', () => {
    const rate = new RateEstimator();
    rate.update(0, 0);
    rate.update(1000, 1000);
    expect(rate.etaSeconds(1000)).toBe(0);
  });

  it('ignores sub-50ms spans rather than reporting an absurd spike', () => {
    const rate = new RateEstimator();
    rate.update(0, 0);
    rate.update(1_000_000, 10);
    expect(rate.bytesPerSecond).toBe(0);
  });

  it('keeps the cumulative total across a pause', () => {
    const rate = new RateEstimator();
    for (let t = 0; t <= 2000; t += 100) rate.update((1_000_000 * t) / 1000, t);

    rate.pause();
    // Total is preserved, so the ETA still reflects real remaining work.
    expect(rate.etaSeconds(4_000_000)).not.toBe(0);
  });
});
