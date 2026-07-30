import { describe, expect, it } from 'vitest';
import { generateCode, generateRoomId, generateUniqueCode } from './codes.js';

describe('generateCode', () => {
  it('always produces six digits, zero padded', () => {
    for (let i = 0; i < 2000; i += 1) {
      expect(generateCode()).toMatch(/^\d{6}$/);
    }
  });

  it('spreads across the code space rather than clustering', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i += 1) seen.add(generateCode());
    // Birthday collisions over 10^6 are expected to be tiny at n=1000.
    expect(seen.size).toBeGreaterThan(980);
  });
});

describe('generateUniqueCode', () => {
  it('skips codes that are already taken', () => {
    const taken = new Set<string>();
    for (let i = 0; i < 50; i += 1) {
      const code = generateUniqueCode((c) => taken.has(c));
      expect(taken.has(code)).toBe(false);
      taken.add(code);
    }
  });

  it('gives up rather than spinning forever when nothing is free', () => {
    expect(() => generateUniqueCode(() => true, 5)).toThrow(/free pairing code/i);
  });
});

describe('generateRoomId', () => {
  it('produces unique opaque ids', () => {
    const ids = new Set(Array.from({ length: 500 }, generateRoomId));
    expect(ids.size).toBe(500);
    expect([...ids][0]).toMatch(/^[0-9a-f-]{36}$/);
  });
});
