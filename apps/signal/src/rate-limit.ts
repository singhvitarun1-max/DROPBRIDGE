/**
 * Fixed-window counter keyed by client IP.
 *
 * This exists specifically to make brute-forcing the 10^6 pairing-code space
 * impractical: at the default 20 attempts/minute an attacker needs on the order
 * of a month of sustained requests from one address to expect a single hit, and
 * rooms expire long before that.
 *
 * In-memory by design — the server holds no state worth sharing across
 * replicas. See docs/deployment.md for the sticky-session requirement that
 * follows from this.
 */
export interface RateLimiterOptions {
  limit: number;
  windowMs: number;
  /** Upper bound on tracked keys, so an IP-spraying client cannot exhaust memory. */
  maxKeys?: number;
}

interface Window {
  count: number;
  resetAt: number;
}

export class RateLimiter {
  private readonly windows = new Map<string, Window>();
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly maxKeys: number;

  constructor(options: RateLimiterOptions) {
    this.limit = options.limit;
    this.windowMs = options.windowMs;
    this.maxKeys = options.maxKeys ?? 10_000;
  }

  /** Records an attempt. Returns false when the caller is over budget. */
  consume(key: string, now = Date.now()): boolean {
    const existing = this.windows.get(key);

    if (!existing || existing.resetAt <= now) {
      if (this.windows.size >= this.maxKeys) this.sweep(now);
      this.windows.set(key, { count: 1, resetAt: now + this.windowMs });
      return true;
    }

    existing.count += 1;
    return existing.count <= this.limit;
  }

  /** Attempts left in the current window. Exposed for tests and diagnostics. */
  remaining(key: string, now = Date.now()): number {
    const existing = this.windows.get(key);
    if (!existing || existing.resetAt <= now) return this.limit;
    return Math.max(0, this.limit - existing.count);
  }

  reset(key?: string): void {
    if (key === undefined) this.windows.clear();
    else this.windows.delete(key);
  }

  sweep(now = Date.now()): void {
    for (const [key, window] of this.windows) {
      if (window.resetAt <= now) this.windows.delete(key);
    }
    // Still full of live windows: drop the oldest half rather than grow forever.
    if (this.windows.size >= this.maxKeys) {
      const keys = [...this.windows.keys()].slice(0, Math.floor(this.maxKeys / 2));
      for (const key of keys) this.windows.delete(key);
    }
  }

  get size(): number {
    return this.windows.size;
  }
}
