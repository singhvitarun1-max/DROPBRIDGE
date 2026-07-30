import { ErrorCode, MAX_PEERS_PER_ROOM, type DeviceInfo, type PeerInfo } from '@dropbridge/protocol';
import { generateRoomId, generateUniqueCode } from './codes.js';

export interface Room {
  id: string;
  code: string;
  createdAt: number;
  /**
   * Deadline for the *pairing* window. Cleared the moment a second device
   * joins, because a 10 GB transfer can easily outlive a 10-minute TTL and
   * killing the room mid-transfer would be indefensible.
   */
  pairingExpiresAt: number | null;
  /**
   * Set when a paired room drops back to one peer. Gives a device that lost
   * Wi-Fi a window to reconnect and resume instead of losing the room.
   */
  graceExpiresAt: number | null;
  everPaired: boolean;
  relayActive: boolean;
  relayBytes: number;
  peers: Map<string, PeerInfo>;
}

export interface RoomRegistryOptions {
  pairingTtlMs: number;
  graceMs: number;
  /** 0 means no cap. */
  relayMaxBytesPerRoom: number;
}

export type JoinResult =
  | { ok: true; room: Room; self: PeerInfo; peer: PeerInfo }
  | { ok: false; code: ErrorCode };

/**
 * All room state, held in memory only.
 *
 * Nothing here is written to disk or to a database — when the process dies,
 * every room dies with it. That is a deliberate part of the product promise,
 * not an unfinished feature.
 */
export class RoomRegistry {
  private readonly rooms = new Map<string, Room>();
  private readonly codeIndex = new Map<string, string>();
  private readonly socketIndex = new Map<string, string>();
  private readonly options: RoomRegistryOptions;

  constructor(options: RoomRegistryOptions) {
    this.options = options;
  }

  create(socketId: string, device: DeviceInfo, now = Date.now()): { room: Room; self: PeerInfo } {
    // A socket only ever belongs to one room; creating implies abandoning any previous one.
    this.leave(socketId, now);

    const code = generateUniqueCode((candidate) => this.codeIndex.has(candidate));
    const self: PeerInfo = { id: socketId, device, joinedAt: now };
    const room: Room = {
      id: generateRoomId(),
      code,
      createdAt: now,
      pairingExpiresAt: now + this.options.pairingTtlMs,
      graceExpiresAt: null,
      everPaired: false,
      relayActive: false,
      relayBytes: 0,
      peers: new Map([[socketId, self]]),
    };

    this.rooms.set(room.id, room);
    this.codeIndex.set(code, room.id);
    this.socketIndex.set(socketId, room.id);

    return { room, self };
  }

  join(socketId: string, code: string, device: DeviceInfo, now = Date.now()): JoinResult {
    const roomId = this.codeIndex.get(code);
    if (!roomId) return { ok: false, code: ErrorCode.INVALID_CODE };

    const room = this.rooms.get(roomId);
    if (!room) return { ok: false, code: ErrorCode.INVALID_CODE };

    if (this.isExpired(room, now)) {
      this.destroy(room.id);
      return { ok: false, code: ErrorCode.ROOM_EXPIRED };
    }

    // Rejoining a room you are already in is a no-op, not an error — this is
    // exactly what a reconnecting socket does.
    const existing = room.peers.get(socketId);
    if (existing) {
      const other = this.otherPeer(room, socketId);
      if (!other) return { ok: false, code: ErrorCode.PEER_UNAVAILABLE };
      return { ok: true, room, self: existing, peer: other };
    }

    if (room.peers.size >= MAX_PEERS_PER_ROOM) return { ok: false, code: ErrorCode.ROOM_FULL };

    this.leave(socketId, now);

    const self: PeerInfo = { id: socketId, device, joinedAt: now };
    room.peers.set(socketId, self);
    room.everPaired = true;
    room.pairingExpiresAt = null;
    room.graceExpiresAt = null;
    this.socketIndex.set(socketId, room.id);

    const peer = this.otherPeer(room, socketId);
    if (!peer) return { ok: false, code: ErrorCode.PEER_UNAVAILABLE };

    return { ok: true, room, self, peer };
  }

  /** Removes a socket from whatever room it was in. Returns the affected room. */
  leave(socketId: string, now = Date.now()): Room | null {
    const roomId = this.socketIndex.get(socketId);
    if (!roomId) return null;

    this.socketIndex.delete(socketId);
    const room = this.rooms.get(roomId);
    if (!room) return null;

    room.peers.delete(socketId);

    if (room.peers.size === 0) {
      this.destroy(room.id);
      return room;
    }

    // One peer left standing: start the reconnect grace window.
    if (room.everPaired) room.graceExpiresAt = now + this.options.graceMs;

    return room;
  }

  rename(socketId: string, device: DeviceInfo): { room: Room; peer: PeerInfo } | null {
    const room = this.roomOfSocket(socketId);
    const peer = room?.peers.get(socketId);
    if (!room || !peer) return null;

    peer.device = device;
    return { room, peer };
  }

  roomOfSocket(socketId: string): Room | null {
    const roomId = this.socketIndex.get(socketId);
    if (!roomId) return null;
    return this.rooms.get(roomId) ?? null;
  }

  /**
   * The other device in a socket's room.
   *
   * Every relayed message routes through this rather than through a
   * client-supplied room id — a client can never address a room it is not in.
   */
  peerOfSocket(socketId: string): { room: Room; peer: PeerInfo } | null {
    const room = this.roomOfSocket(socketId);
    if (!room) return null;
    const peer = this.otherPeer(room, socketId);
    if (!peer) return null;
    return { room, peer };
  }

  activateRelay(socketId: string): Room | null {
    const room = this.roomOfSocket(socketId);
    if (!room) return null;
    room.relayActive = true;
    return room;
  }

  /**
   * Meters relayed bytes against the optional per-room budget.
   * Returns false once the room has exhausted it.
   */
  chargeRelay(room: Room, bytes: number): boolean {
    const cap = this.options.relayMaxBytesPerRoom;
    room.relayBytes += bytes;
    if (cap === 0) return true;
    return room.relayBytes <= cap;
  }

  get(roomId: string): Room | null {
    return this.rooms.get(roomId) ?? null;
  }

  getByCode(code: string): Room | null {
    const roomId = this.codeIndex.get(code);
    return roomId ? (this.rooms.get(roomId) ?? null) : null;
  }

  isExpired(room: Room, now = Date.now()): boolean {
    if (room.pairingExpiresAt !== null && now >= room.pairingExpiresAt) return true;
    if (room.graceExpiresAt !== null && now >= room.graceExpiresAt) return true;
    return false;
  }

  /** Drops every timed-out room. Returns the ids so callers can notify sockets. */
  sweep(now = Date.now()): Room[] {
    const expired: Room[] = [];
    for (const room of this.rooms.values()) {
      if (this.isExpired(room, now)) expired.push(room);
    }
    for (const room of expired) this.destroy(room.id);
    return expired;
  }

  destroy(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;

    this.codeIndex.delete(room.code);
    for (const peerId of room.peers.keys()) this.socketIndex.delete(peerId);
    this.rooms.delete(roomId);
  }

  clear(): void {
    this.rooms.clear();
    this.codeIndex.clear();
    this.socketIndex.clear();
  }

  stats(): { rooms: number; pairedRooms: number; sockets: number } {
    let paired = 0;
    for (const room of this.rooms.values()) {
      if (room.peers.size >= MAX_PEERS_PER_ROOM) paired += 1;
    }
    return { rooms: this.rooms.size, pairedRooms: paired, sockets: this.socketIndex.size };
  }

  private otherPeer(room: Room, socketId: string): PeerInfo | null {
    for (const [id, peer] of room.peers) {
      if (id !== socketId) return peer;
    }
    return null;
  }
}
