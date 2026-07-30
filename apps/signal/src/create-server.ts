import { createServer, type Server as HttpServer } from 'node:http';
import { Server as IOServer } from 'socket.io';
import { config } from './config.js';
import { createApp } from './app.js';
import { logger } from './logger.js';
import { RateLimiter } from './rate-limit.js';
import { RoomRegistry } from './rooms.js';
import { registerSocketHandlers, type SignalServer } from './socket.js';

export interface SignalService {
  http: HttpServer;
  io: SignalServer;
  rooms: RoomRegistry;
  listen(port?: number, host?: string): Promise<number>;
  close(): Promise<void>;
}

/**
 * Builds the whole service without binding a port.
 *
 * Keeping construction separate from listening is what lets the integration
 * tests spin up a real server on an ephemeral port and tear it down cleanly.
 */
export function createSignalService(): SignalService {
  const startedAt = Date.now();

  const rooms = new RoomRegistry({
    pairingTtlMs: config.ROOM_TTL_MS,
    graceMs: config.ROOM_GRACE_MS,
    relayMaxBytesPerRoom: config.RELAY_MAX_BYTES_PER_ROOM,
  });

  const joinLimiter = new RateLimiter({
    limit: config.JOIN_RATE_LIMIT,
    windowMs: config.JOIN_RATE_WINDOW_MS,
  });

  const app = createApp({ rooms, startedAt });
  const http = createServer(app);

  const io: SignalServer = new IOServer(http, {
    cors: { origin: config.corsOrigins, credentials: false },
    maxHttpBufferSize: config.MAX_MESSAGE_BYTES,
    // Relay chunks are large and frequent; polling would fall apart under them.
    transports: ['websocket', 'polling'],
    pingInterval: 20_000,
    pingTimeout: 25_000,
  });

  registerSocketHandlers({ io, rooms, joinLimiter });

  const sweeper = setInterval(() => {
    const expired = rooms.sweep();
    for (const room of expired) {
      for (const peerId of room.peers.keys()) io.to(peerId).emit('room:expired');
      if (room.peers.size > 0) logger.info('room expired', { roomId: room.id });
    }
    joinLimiter.sweep();
  }, config.SWEEP_INTERVAL_MS);

  // Never let the sweep timer be the reason the process refuses to exit.
  sweeper.unref?.();

  return {
    http,
    io,
    rooms,

    listen(port = config.PORT, host = config.HOST): Promise<number> {
      return new Promise((resolve, reject) => {
        http.once('error', reject);
        http.listen(port, host, () => {
          http.off('error', reject);
          const address = http.address();
          const bound = typeof address === 'object' && address ? address.port : port;
          logger.info('signal server listening', {
            port: bound,
            host,
            relay: config.ENABLE_RELAY,
            env: config.NODE_ENV,
          });
          resolve(bound);
        });
      });
    },

    async close(): Promise<void> {
      clearInterval(sweeper);
      rooms.clear();
      await io.close();
      await new Promise<void>((resolve) => http.close(() => resolve()));
    },
  };
}
