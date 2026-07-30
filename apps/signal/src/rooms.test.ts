import { beforeEach, describe, expect, it } from 'vitest';
import { ErrorCode, type DeviceInfo } from '@dropbridge/protocol';
import { RoomRegistry } from './rooms.js';

const device = (name: string): DeviceInfo => ({
  name,
  kind: 'desktop',
  platform: 'Windows',
  browser: 'Chrome',
});

const PAIRING_TTL = 10_000;
const GRACE = 5_000;

describe('RoomRegistry', () => {
  let rooms: RoomRegistry;

  beforeEach(() => {
    rooms = new RoomRegistry({
      pairingTtlMs: PAIRING_TTL,
      graceMs: GRACE,
      relayMaxBytesPerRoom: 0,
    });
  });

  describe('create', () => {
    it('issues a six-digit code and registers the creator', () => {
      const { room, self } = rooms.create('s1', device('PC'), 1000);

      expect(room.code).toMatch(/^\d{6}$/);
      expect(room.peers.size).toBe(1);
      expect(self.id).toBe('s1');
      expect(room.pairingExpiresAt).toBe(1000 + PAIRING_TTL);
    });

    it('issues distinct codes across rooms', () => {
      const codes = new Set<string>();
      for (let i = 0; i < 200; i += 1) codes.add(rooms.create(`s${i}`, device('PC')).room.code);
      expect(codes.size).toBe(200);
    });

    it('abandons a previous room when the same socket creates again', () => {
      const first = rooms.create('s1', device('PC')).room;
      rooms.create('s1', device('PC'));

      expect(rooms.get(first.id)).toBeNull();
      expect(rooms.getByCode(first.code)).toBeNull();
    });
  });

  describe('join', () => {
    it('pairs a second device and links both peers', () => {
      const { room } = rooms.create('s1', device('PC'), 1000);
      const result = rooms.join('s2', room.code, device('Phone'), 2000);

      expect(result.ok).toBe(true);
      if (!result.ok) return;

      expect(result.peer.id).toBe('s1');
      expect(result.self.id).toBe('s2');
      expect(result.room.peers.size).toBe(2);
    });

    it('clears the pairing deadline once paired, so a long transfer is never cut off', () => {
      const { room } = rooms.create('s1', device('PC'), 1000);
      rooms.join('s2', room.code, device('Phone'), 2000);

      expect(room.pairingExpiresAt).toBeNull();
      // Well past the original TTL, and still alive.
      expect(rooms.isExpired(room, 1000 + PAIRING_TTL * 100)).toBe(false);
    });

    it('rejects an unknown code', () => {
      const result = rooms.join('s2', '000001', device('Phone'));
      expect(result).toEqual({ ok: false, code: ErrorCode.INVALID_CODE });
    });

    it('rejects a third device', () => {
      const { room } = rooms.create('s1', device('PC'));
      rooms.join('s2', room.code, device('Phone'));

      const third = rooms.join('s3', room.code, device('Tablet'));
      expect(third).toEqual({ ok: false, code: ErrorCode.ROOM_FULL });
    });

    it('rejects a code whose pairing window has passed and reclaims the code', () => {
      const { room } = rooms.create('s1', device('PC'), 1000);
      const result = rooms.join('s2', room.code, device('Phone'), 1000 + PAIRING_TTL + 1);

      expect(result).toEqual({ ok: false, code: ErrorCode.ROOM_EXPIRED });
      expect(rooms.getByCode(room.code)).toBeNull();
    });

    it('treats a rejoin by an existing member as a no-op', () => {
      const { room } = rooms.create('s1', device('PC'));
      rooms.join('s2', room.code, device('Phone'));

      const again = rooms.join('s2', room.code, device('Phone'));
      expect(again.ok).toBe(true);
      expect(room.peers.size).toBe(2);
    });
  });

  describe('leave and expiry', () => {
    it('destroys the room when the last peer leaves', () => {
      const { room } = rooms.create('s1', device('PC'));
      rooms.leave('s1');

      expect(rooms.get(room.id)).toBeNull();
      expect(rooms.getByCode(room.code)).toBeNull();
    });

    it('opens a reconnect grace window when a paired room loses one peer', () => {
      const { room } = rooms.create('s1', device('PC'), 1000);
      rooms.join('s2', room.code, device('Phone'), 2000);

      rooms.leave('s2', 3000);

      expect(room.graceExpiresAt).toBe(3000 + GRACE);
      expect(rooms.isExpired(room, 3000 + GRACE - 1)).toBe(false);
      expect(rooms.isExpired(room, 3000 + GRACE)).toBe(true);
    });

    it('clears the grace window when the peer comes back', () => {
      const { room } = rooms.create('s1', device('PC'), 1000);
      rooms.join('s2', room.code, device('Phone'), 2000);
      rooms.leave('s2', 3000);

      rooms.join('s2b', room.code, device('Phone'), 4000);
      expect(room.graceExpiresAt).toBeNull();
    });

    it('sweeps only rooms past their deadline', () => {
      const live = rooms.create('s1', device('PC'), 1000).room;
      const stale = rooms.create('s2', device('PC'), 1000).room;
      // Keep `live` alive by pairing it.
      rooms.join('s3', live.code, device('Phone'), 1500);

      const swept = rooms.sweep(1000 + PAIRING_TTL + 1);

      expect(swept.map((r) => r.id)).toEqual([stale.id]);
      expect(rooms.get(live.id)).not.toBeNull();
    });
  });

  describe('routing', () => {
    it('resolves the other peer from a socket id alone', () => {
      const { room } = rooms.create('s1', device('PC'));
      rooms.join('s2', room.code, device('Phone'));

      expect(rooms.peerOfSocket('s1')?.peer.id).toBe('s2');
      expect(rooms.peerOfSocket('s2')?.peer.id).toBe('s1');
    });

    it('returns null for a socket with no partner, so nothing can be routed', () => {
      rooms.create('s1', device('PC'));
      expect(rooms.peerOfSocket('s1')).toBeNull();
      expect(rooms.peerOfSocket('unknown')).toBeNull();
    });

    it('renames a device in place and keeps routing intact', () => {
      const { room } = rooms.create('s1', device('PC'));
      rooms.join('s2', room.code, device('Phone'));

      rooms.rename('s1', device('Renamed PC'));
      expect(rooms.peerOfSocket('s2')?.peer.device.name).toBe('Renamed PC');
    });
  });

  describe('relay budget', () => {
    it('never caps when the budget is zero', () => {
      const { room } = rooms.create('s1', device('PC'));
      expect(rooms.chargeRelay(room, 10 ** 12)).toBe(true);
    });

    it('stops the room once the configured budget is exhausted', () => {
      const capped = new RoomRegistry({
        pairingTtlMs: PAIRING_TTL,
        graceMs: GRACE,
        relayMaxBytesPerRoom: 1000,
      });
      const { room } = capped.create('s1', device('PC'));

      expect(capped.chargeRelay(room, 600)).toBe(true);
      expect(capped.chargeRelay(room, 400)).toBe(true);
      expect(capped.chargeRelay(room, 1)).toBe(false);
    });
  });

  it('reports stats without exposing codes', () => {
    const { room } = rooms.create('s1', device('PC'));
    rooms.join('s2', room.code, device('Phone'));
    rooms.create('s3', device('Other'));

    expect(rooms.stats()).toEqual({ rooms: 2, pairedRooms: 1, sockets: 3 });
  });
});
