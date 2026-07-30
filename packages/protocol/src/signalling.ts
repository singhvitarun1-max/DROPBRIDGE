import { z } from 'zod';
import { PAIRING_CODE_LENGTH } from './constants.js';
import type { ErrorCode } from './errors.js';

/* -------------------------------------------------------------------------- */
/* Shared shapes                                                              */
/* -------------------------------------------------------------------------- */

export const deviceKindSchema = z.enum(['mobile', 'tablet', 'desktop', 'unknown']);
export type DeviceKind = z.infer<typeof deviceKindSchema>;

/**
 * What one device advertises about itself. Purely cosmetic — the server stores
 * it only for the lifetime of the room so the other side can render a name.
 */
export const deviceInfoSchema = z.object({
  /** Human label, e.g. "Tarun's Windows PC". User-editable in settings. */
  name: z.string().min(1).max(64),
  kind: deviceKindSchema,
  /** e.g. "Windows", "Android", "iOS", "macOS", "Linux" */
  platform: z.string().max(32),
  /** e.g. "Chrome", "Safari", "Firefox" */
  browser: z.string().max(32),
});
export type DeviceInfo = z.infer<typeof deviceInfoSchema>;

export const peerInfoSchema = z.object({
  id: z.string(),
  device: deviceInfoSchema,
  joinedAt: z.number(),
});
export type PeerInfo = z.infer<typeof peerInfoSchema>;

export const pairingCodeSchema = z
  .string()
  .trim()
  .regex(new RegExp(`^\\d{${PAIRING_CODE_LENGTH}}$`), 'Pairing code must be 6 digits');

/* -------------------------------------------------------------------------- */
/* Client -> Server payloads                                                  */
/* -------------------------------------------------------------------------- */

export const roomCreateSchema = z.object({
  device: deviceInfoSchema,
});
export type RoomCreatePayload = z.infer<typeof roomCreateSchema>;

export const roomJoinSchema = z.object({
  code: pairingCodeSchema,
  device: deviceInfoSchema,
});
export type RoomJoinPayload = z.infer<typeof roomJoinSchema>;

/**
 * SDP and ICE are passed through opaquely. We bound their size so a hostile
 * client cannot use the room as a free message bus.
 */
export const sdpSchema = z.object({
  type: z.enum(['offer', 'answer']),
  sdp: z.string().max(64_000),
});
export type SdpPayload = z.infer<typeof sdpSchema>;

export const iceCandidateSchema = z.object({
  candidate: z.string().max(4_000),
  sdpMid: z.string().max(64).nullable().optional(),
  sdpMLineIndex: z.number().int().min(0).max(64).nullable().optional(),
  usernameFragment: z.string().max(256).nullable().optional(),
});
export type IceCandidatePayload = z.infer<typeof iceCandidateSchema>;

/** Sent when a peer gives up on ICE and wants the server to relay bytes. */
export const relayActivateSchema = z.object({
  reason: z.enum(['ice-failed', 'ice-timeout', 'manual']),
});
export type RelayActivatePayload = z.infer<typeof relayActivateSchema>;

/* -------------------------------------------------------------------------- */
/* Acknowledgement shapes (Socket.IO callback results)                        */
/* -------------------------------------------------------------------------- */

export type Ack<T> = { ok: true; data: T } | { ok: false; code: ErrorCode };

export interface RoomCreateResult {
  roomId: string;
  code: string;
  selfId: string;
  expiresAt: number;
}

export interface RoomJoinResult {
  roomId: string;
  selfId: string;
  /** The device that created the room. Present because join always follows create. */
  peer: PeerInfo;
  expiresAt: number;
  /**
   * The joining peer is always the WebRTC *offerer*. Fixing the role here
   * removes any chance of a glare (both-offer) collision.
   */
  shouldInitiate: boolean;
}

/* -------------------------------------------------------------------------- */
/* Typed Socket.IO event maps                                                 */
/* -------------------------------------------------------------------------- */

/** Events the server emits to clients. */
export interface ServerToClientEvents {
  'peer:joined': (peer: PeerInfo) => void;
  'peer:left': (data: { peerId: string; reason: 'disconnect' | 'leave' }) => void;
  'peer:renamed': (data: { peerId: string; device: DeviceInfo }) => void;

  'signal:description': (data: { from: string; description: SdpPayload }) => void;
  'signal:ice': (data: { from: string; candidate: IceCandidatePayload }) => void;

  'relay:activated': (data: { reason: RelayActivatePayload['reason'] }) => void;
  'relay:control': (data: string) => void;
  'relay:data': (data: ArrayBuffer) => void;

  'room:expired': () => void;
  'server:error': (data: { code: ErrorCode }) => void;
}

/** Events clients emit to the server. */
export interface ClientToServerEvents {
  'room:create': (payload: RoomCreatePayload, ack: (res: Ack<RoomCreateResult>) => void) => void;
  'room:join': (payload: RoomJoinPayload, ack: (res: Ack<RoomJoinResult>) => void) => void;
  'room:leave': (ack?: (res: Ack<null>) => void) => void;
  'room:rename': (payload: { device: DeviceInfo }, ack?: (res: Ack<null>) => void) => void;

  'signal:description': (payload: SdpPayload, ack?: (res: Ack<null>) => void) => void;
  'signal:ice': (payload: IceCandidatePayload, ack?: (res: Ack<null>) => void) => void;

  'relay:activate': (payload: RelayActivatePayload, ack?: (res: Ack<null>) => void) => void;
  'relay:control': (payload: string) => void;
  'relay:data': (payload: ArrayBuffer | Uint8Array) => void;
}

/** Per-socket state the server keeps in memory. Never persisted. */
export interface SocketData {
  roomId?: string;
  device?: DeviceInfo;
  joinedAt?: number;
}
