import type { Server, Socket } from 'socket.io';
import {
  ErrorCode,
  deviceInfoSchema,
  iceCandidateSchema,
  roomCreateSchema,
  roomJoinSchema,
  sdpSchema,
  type Ack,
  type ClientToServerEvents,
  type RelayActivatePayload,
  type ServerToClientEvents,
  type SocketData,
} from '@dropbridge/protocol';
import { z } from 'zod';
import { config } from './config.js';
import { logger } from './logger.js';
import { RateLimiter } from './rate-limit.js';
import type { RoomRegistry } from './rooms.js';

export type SignalServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;
export type SignalSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

const relayActivateSchema = z.object({
  reason: z.enum(['ice-failed', 'ice-timeout', 'manual']),
});

const fail = (code: ErrorCode): Ack<never> => ({ ok: false, code });
const succeed = <T>(data: T): Ack<T> => ({ ok: true, data });

/**
 * Socket.IO acks are optional on the wire, so a malicious or simply older
 * client can omit the callback. Every handler goes through this rather than
 * calling `ack(...)` directly, which would throw on `undefined`.
 */
function respond<T>(ack: ((res: Ack<T>) => void) | undefined, result: Ack<T>): void {
  if (typeof ack === 'function') ack(result);
}

function clientIp(socket: SignalSocket): string {
  if (config.TRUST_PROXY) {
    const forwarded = socket.handshake.headers['x-forwarded-for'];
    const first = Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0];
    if (first?.trim()) return first.trim();
  }
  return socket.handshake.address;
}

export interface SocketHandlerDeps {
  io: SignalServer;
  rooms: RoomRegistry;
  joinLimiter: RateLimiter;
}

export function registerSocketHandlers({ io, rooms, joinLimiter }: SocketHandlerDeps): void {
  io.on('connection', (socket: SignalSocket) => {
    logger.debug('socket connected', { socketId: socket.id });

    /* ---------------------------------------------------------------- */
    /* Room lifecycle                                                   */
    /* ---------------------------------------------------------------- */

    socket.on('room:create', (payload, ack) => {
      const parsed = roomCreateSchema.safeParse(payload);
      if (!parsed.success) return respond(ack, fail(ErrorCode.BAD_PAYLOAD));

      const { room } = rooms.create(socket.id, parsed.data.device);
      socket.data.roomId = room.id;
      socket.data.device = parsed.data.device;
      socket.data.joinedAt = Date.now();

      logger.info('room created', { roomId: room.id });

      respond(
        ack,
        succeed({
          roomId: room.id,
          code: room.code,
          selfId: socket.id,
          expiresAt: room.pairingExpiresAt ?? 0,
        }),
      );
    });

    socket.on('room:join', (payload, ack) => {
      if (!joinLimiter.consume(clientIp(socket))) {
        logger.warn('join rate limited');
        return respond(ack, fail(ErrorCode.RATE_LIMITED));
      }

      const parsed = roomJoinSchema.safeParse(payload);
      // A malformed code is reported as INVALID_CODE, not BAD_PAYLOAD: the two
      // must be indistinguishable so the endpoint is not an oracle for which
      // codes exist.
      if (!parsed.success) return respond(ack, fail(ErrorCode.INVALID_CODE));

      const result = rooms.join(socket.id, parsed.data.code, parsed.data.device);
      if (!result.ok) return respond(ack, fail(result.code));

      const { room, self, peer } = result;
      socket.data.roomId = room.id;
      socket.data.device = parsed.data.device;
      socket.data.joinedAt = self.joinedAt;

      logger.info('room joined', { roomId: room.id });

      // Tell the existing device someone arrived...
      io.to(peer.id).emit('peer:joined', self);

      // ...and hand the joiner the offerer role. Fixing it here means the two
      // sides can never both create an offer and collide.
      respond(
        ack,
        succeed({
          roomId: room.id,
          selfId: socket.id,
          peer,
          expiresAt: 0,
          shouldInitiate: true,
        }),
      );
    });

    socket.on('room:leave', (ack) => {
      // `leave` has already removed this socket, so the remaining entries are
      // exactly the peers that still need telling.
      const room = rooms.leave(socket.id);
      if (room) {
        for (const peerId of room.peers.keys()) {
          io.to(peerId).emit('peer:left', { peerId: socket.id, reason: 'leave' });
        }
      }
      socket.data.roomId = undefined;
      respond(ack, succeed(null));
    });

    socket.on('room:rename', (payload, ack) => {
      const parsed = deviceInfoSchema.safeParse(payload?.device);
      if (!parsed.success) return respond(ack, fail(ErrorCode.BAD_PAYLOAD));

      const renamed = rooms.rename(socket.id, parsed.data);
      if (!renamed) return respond(ack, fail(ErrorCode.NOT_IN_ROOM));

      socket.data.device = parsed.data;
      const other = rooms.peerOfSocket(socket.id);
      if (other) {
        io.to(other.peer.id).emit('peer:renamed', { peerId: socket.id, device: parsed.data });
      }
      respond(ack, succeed(null));
    });

    /* ---------------------------------------------------------------- */
    /* WebRTC handshake brokering                                       */
    /* ---------------------------------------------------------------- */

    socket.on('signal:description', (payload, ack) => {
      const parsed = sdpSchema.safeParse(payload);
      if (!parsed.success) return respond(ack, fail(ErrorCode.BAD_PAYLOAD));

      const target = rooms.peerOfSocket(socket.id);
      if (!target) return respond(ack, fail(ErrorCode.PEER_UNAVAILABLE));

      io.to(target.peer.id).emit('signal:description', {
        from: socket.id,
        description: parsed.data,
      });
      respond(ack, succeed(null));
    });

    socket.on('signal:ice', (payload, ack) => {
      const parsed = iceCandidateSchema.safeParse(payload);
      if (!parsed.success) return respond(ack, fail(ErrorCode.BAD_PAYLOAD));

      const target = rooms.peerOfSocket(socket.id);
      if (!target) return respond(ack, fail(ErrorCode.PEER_UNAVAILABLE));

      io.to(target.peer.id).emit('signal:ice', { from: socket.id, candidate: parsed.data });
      respond(ack, succeed(null));
    });

    /* ---------------------------------------------------------------- */
    /* Relay fallback                                                   */
    /* ---------------------------------------------------------------- */

    socket.on('relay:activate', (payload, ack) => {
      if (!config.ENABLE_RELAY) return respond(ack, fail(ErrorCode.RELAY_DISABLED));

      const parsed = relayActivateSchema.safeParse(payload);
      if (!parsed.success) return respond(ack, fail(ErrorCode.BAD_PAYLOAD));

      const target = rooms.peerOfSocket(socket.id);
      if (!target) return respond(ack, fail(ErrorCode.PEER_UNAVAILABLE));

      rooms.activateRelay(socket.id);
      const reason: RelayActivatePayload['reason'] = parsed.data.reason;

      logger.info('relay activated', { roomId: target.room.id, reason });

      // Both sides switch together, so neither can be left waiting on a dead
      // data channel while the other has moved on.
      io.to(target.peer.id).emit('relay:activated', { reason });
      socket.emit('relay:activated', { reason });
      respond(ack, succeed(null));
    });

    socket.on('relay:control', (raw) => {
      if (!config.ENABLE_RELAY || typeof raw !== 'string') return;

      const target = rooms.peerOfSocket(socket.id);
      if (!target || !target.room.relayActive) return;

      io.to(target.peer.id).emit('relay:control', raw);
    });

    socket.on('relay:data', (payload) => {
      if (!config.ENABLE_RELAY) return;

      const target = rooms.peerOfSocket(socket.id);
      if (!target || !target.room.relayActive) return;

      const bytes = toArrayBuffer(payload);
      if (!bytes) return;

      if (!rooms.chargeRelay(target.room, bytes.byteLength)) {
        socket.emit('server:error', { code: ErrorCode.RELAY_DISABLED });
        return;
      }

      // Forwarded synchronously and then forgotten. Nothing is queued, nothing
      // is written to disk, and no copy outlives this call stack.
      io.to(target.peer.id).emit('relay:data', bytes);
    });

    /* ---------------------------------------------------------------- */
    /* Teardown                                                         */
    /* ---------------------------------------------------------------- */

    socket.on('disconnect', (reason) => {
      const room = rooms.leave(socket.id);
      if (room) {
        for (const peerId of room.peers.keys()) {
          io.to(peerId).emit('peer:left', { peerId: socket.id, reason: 'disconnect' });
        }
      }
      logger.debug('socket disconnected', { socketId: socket.id, reason });
    });
  });
}

function toArrayBuffer(payload: unknown): ArrayBuffer | null {
  if (payload instanceof ArrayBuffer) return payload;
  if (ArrayBuffer.isView(payload)) {
    const view = payload as ArrayBufferView;
    return view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength) as ArrayBuffer;
  }
  return null;
}
