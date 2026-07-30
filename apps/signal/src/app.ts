import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import helmet from 'helmet';
import { PROTOCOL_VERSION } from '@dropbridge/protocol';
import { config } from './config.js';
import type { RoomRegistry } from './rooms.js';

export interface AppDeps {
  rooms: RoomRegistry;
  startedAt: number;
}

/**
 * The HTTP surface is intentionally tiny — everything real happens over the
 * socket. These routes exist for platform health checks and for the client to
 * discover server capabilities before it commits to a transfer.
 */
export function createApp({ rooms, startedAt }: AppDeps): Express {
  const app = express();

  if (config.TRUST_PROXY) app.set('trust proxy', 1);

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigins, credentials: false }));
  app.use(express.json({ limit: '16kb' }));

  app.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      uptimeMs: Date.now() - startedAt,
      protocolVersion: PROTOCOL_VERSION,
    });
  });

  /**
   * Room counts only — never codes, never device names. Enough to graph load,
   * useless to anyone trying to find a room to join.
   */
  app.get('/metrics', (_req: Request, res: Response) => {
    res.json({ ...rooms.stats(), uptimeMs: Date.now() - startedAt });
  });

  /** Lets the client learn whether relay fallback is available before it needs it. */
  app.get('/api/capabilities', (_req: Request, res: Response) => {
    res.json({
      protocolVersion: PROTOCOL_VERSION,
      relayEnabled: config.ENABLE_RELAY,
      maxMessageBytes: config.MAX_MESSAGE_BYTES,
      roomTtlMs: config.ROOM_TTL_MS,
    });
  });

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'Not found' });
  });

  return app;
}
