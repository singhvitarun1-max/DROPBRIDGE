import { describe, expect, it } from 'vitest';
import { RateLimiter } from './rate-limit.js';

describe('RateLimiter', () => {
  it('allows exactly `limit` attempts inside the window', () => {
    const limiter = new RateLimiter({ limit: 3, windowMs: 1000 });

    expect(limiter.consume('ip', 0)).toBe(true);
    expect(limiter.consume('ip', 100)).toBe(true);
    expect(limiter.consume('ip', 200)).toBe(true);
    expect(limiter.consume('ip', 300)).toBe(false);
  });

  it('starts a fresh window once the old one lapses', () => {
    const limiter = new RateLimiter({ limit: 1, windowMs: 1000 });

    expect(limiter.consume('ip', 0)).toBe(true);
    expect(limiter.consume('ip', 500)).toBe(false);
    expect(limiter.consume('ip', 1000)).toBe(true);
  });

  it('tracks each key independently', () => {
    const limiter = new RateLimiter({ limit: 1, windowMs: 1000 });

    expect(limiter.consume('a', 0)).toBe(true);
    expect(limiter.consume('b', 0)).toBe(true);
    expect(limiter.consume('a', 0)).toBe(false);
  });

  it('reports remaining budget', () => {
    const limiter = new RateLimiter({ limit: 5, windowMs: 1000 });

    expect(limiter.remaining('ip', 0)).toBe(5);
    limiter.consume('ip', 0);
    limiter.consume('ip', 0);
    expect(limiter.remaining('ip', 0)).toBe(3);
    expect(limiter.remaining('ip', 2000)).toBe(5);
  });

  it('drops lapsed windows on sweep', () => {
    const limiter = new RateLimiter({ limit: 1, windowMs: 1000 });
    limiter.consume('a', 0);
    limiter.consume('b', 0);

    expect(limiter.size).toBe(2);
    limiter.sweep(2000);
    expect(limiter.size).toBe(0);
  });

  it('bounds memory when an attacker sprays unique keys', () => {
    const limiter = new RateLimiter({ limit: 1, windowMs: 60_000, maxKeys: 100 });

    for (let i = 0; i < 500; i += 1) limiter.consume(`ip-${i}`, 0);

    expect(limiter.size).toBeLessThanOrEqual(100);
  });
});
