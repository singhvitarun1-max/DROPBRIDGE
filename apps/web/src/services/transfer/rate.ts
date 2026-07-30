/**
 * Throughput and ETA estimation.
 *
 * A naive "bytes ÷ elapsed" average is useless here: it is dominated by the
 * slow start, so a transfer that has sped up still shows a pessimistic ETA
 * minutes later. A short sliding window tracks what the link is doing *now*,
 * and exponential smoothing on top stops the readout flickering between
 * chunks.
 */

interface Sample {
  at: number;
  bytes: number;
}

const WINDOW_MS = 5_000;
const MIN_SAMPLES = 2;
/** Weight for the newest reading. Lower is smoother but slower to react. */
const SMOOTHING = 0.25;

export class RateEstimator {
  private samples: Sample[] = [];
  private smoothed = 0;
  private total = 0;

  /** Records cumulative progress. Safe to call on every chunk. */
  update(bytesTransferred: number, now = Date.now()): void {
    this.total = bytesTransferred;
    this.samples.push({ at: now, bytes: bytesTransferred });

    const cutoff = now - WINDOW_MS;
    // Keep one sample older than the cutoff so a slow link still has a span.
    let firstKeep = 0;
    for (let i = 0; i < this.samples.length; i += 1) {
      const sample = this.samples[i];
      if (sample && sample.at >= cutoff) {
        firstKeep = Math.max(0, i - 1);
        break;
      }
      firstKeep = i;
    }
    if (firstKeep > 0) this.samples = this.samples.slice(firstKeep);

    const instant = this.instantRate();
    if (instant === null) return;

    this.smoothed = this.smoothed === 0 ? instant : this.smoothed + SMOOTHING * (instant - this.smoothed);
  }

  private instantRate(): number | null {
    if (this.samples.length < MIN_SAMPLES) return null;

    const first = this.samples[0];
    const last = this.samples[this.samples.length - 1];
    if (!first || !last) return null;

    const elapsedMs = last.at - first.at;
    // Sub-50ms spans divide by noise and produce absurd spikes.
    if (elapsedMs < 50) return null;

    const delta = last.bytes - first.bytes;
    if (delta < 0) return null;

    return (delta / elapsedMs) * 1000;
  }

  /** Smoothed bytes per second. Zero until there is enough signal. */
  get bytesPerSecond(): number {
    return Math.max(0, this.smoothed);
  }

  /** Seconds remaining, or null while the estimate would be meaningless. */
  etaSeconds(totalBytes: number): number | null {
    const remaining = totalBytes - this.total;
    if (remaining <= 0) return 0;

    const rate = this.bytesPerSecond;
    if (rate < 1) return null;

    return remaining / rate;
  }

  /** Clears the window without losing the cumulative total — used on resume. */
  pause(): void {
    this.samples = [];
  }

  reset(): void {
    this.samples = [];
    this.smoothed = 0;
    this.total = 0;
  }
}
