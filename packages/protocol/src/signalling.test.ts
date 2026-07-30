import { describe, expect, it } from 'vitest';
import { deviceInfoSchema, pairingCodeSchema, roomJoinSchema, sdpSchema } from './signalling.js';

const validDevice = {
  name: "Tarun's Windows PC",
  kind: 'desktop' as const,
  platform: 'Windows',
  browser: 'Chrome',
};

describe('pairingCodeSchema', () => {
  it('accepts exactly six digits', () => {
    expect(pairingCodeSchema.parse('482913')).toBe('482913');
    expect(pairingCodeSchema.parse('000000')).toBe('000000');
  });

  it('trims surrounding whitespace from a pasted code', () => {
    expect(pairingCodeSchema.parse('  482913 ')).toBe('482913');
  });

  it('rejects wrong lengths and non-digits', () => {
    for (const bad of ['48291', '4829134', '48291a', '', '4 8 2 9 1 3']) {
      expect(pairingCodeSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe('deviceInfoSchema', () => {
  it('accepts a well-formed device', () => {
    expect(deviceInfoSchema.safeParse(validDevice).success).toBe(true);
  });

  it('rejects an empty or oversized name', () => {
    expect(deviceInfoSchema.safeParse({ ...validDevice, name: '' }).success).toBe(false);
    expect(deviceInfoSchema.safeParse({ ...validDevice, name: 'x'.repeat(65) }).success).toBe(false);
  });

  it('rejects an unknown device kind', () => {
    expect(deviceInfoSchema.safeParse({ ...validDevice, kind: 'toaster' }).success).toBe(false);
  });
});

describe('roomJoinSchema', () => {
  it('validates code and device together', () => {
    const result = roomJoinSchema.safeParse({ code: '123456', device: validDevice });
    expect(result.success).toBe(true);
  });

  it('rejects a join with a bad code', () => {
    expect(roomJoinSchema.safeParse({ code: 'abcdef', device: validDevice }).success).toBe(false);
  });
});

describe('sdpSchema', () => {
  it('accepts an offer and an answer', () => {
    expect(sdpSchema.safeParse({ type: 'offer', sdp: 'v=0...' }).success).toBe(true);
    expect(sdpSchema.safeParse({ type: 'answer', sdp: 'v=0...' }).success).toBe(true);
  });

  it('caps SDP size so a room cannot be abused as a message bus', () => {
    expect(sdpSchema.safeParse({ type: 'offer', sdp: 'x'.repeat(64_001) }).success).toBe(false);
  });
});
