import { FRAME_HEADER_BYTES } from './constants.js';
import type { ErrorCode } from './errors.js';

/**
 * The peer-to-peer wire protocol.
 *
 * Two logical streams run between peers, and the Transport interface exposes
 * them separately so the same code drives a WebRTC data channel pair or the
 * server relay:
 *
 *   control — JSON text, ordered + reliable (offers, accepts, ACKs, control)
 *   data    — binary chunk frames, ordered + reliable
 *
 * Keeping JSON off the binary stream means we never have to sniff a message's
 * type, which is where hand-rolled framing usually goes wrong.
 */

/* -------------------------------------------------------------------------- */
/* File metadata                                                              */
/* -------------------------------------------------------------------------- */

export interface FileMeta {
  /** Session-local numeric id. Small, so it fits the 4-byte frame header. */
  fileId: number;
  name: string;
  size: number;
  mime: string;
  lastModified: number;
  /**
   * Set when the file came from a folder pick, e.g. "photos/2024/img.jpg".
   * The receiver uses it to rebuild the tree where the sink supports it.
   */
  relativePath?: string;
}

/* -------------------------------------------------------------------------- */
/* Control messages                                                           */
/* -------------------------------------------------------------------------- */

export interface HelloMessage {
  type: 'hello';
  protocolVersion: number;
  /** Largest chunk this peer is willing to send/receive. */
  maxChunkSize: number;
  device: { name: string; platform: string };
  capabilities: string[];
}

/** Sender proposes a batch. Nothing moves until the receiver accepts. */
export interface BatchOfferMessage {
  type: 'batch-offer';
  batchId: string;
  files: FileMeta[];
  totalBytes: number;
}

export interface BatchAcceptMessage {
  type: 'batch-accept';
  batchId: string;
  /** Files the receiver is willing to take — allows partial accept later. */
  acceptedFileIds: number[];
}

export interface BatchDeclineMessage {
  type: 'batch-decline';
  batchId: string;
  reason?: string;
}

/** Sent immediately before the first chunk of a file. */
export interface FileStartMessage {
  type: 'file-start';
  batchId: string;
  fileId: number;
  chunkSize: number;
  totalChunks: number;
  /** Resume point; 0 for a fresh start. */
  startSeq: number;
}

/** Cumulative ACK: every chunk up to and including `seq` is safely written. */
export interface FileAckMessage {
  type: 'file-ack';
  fileId: number;
  seq: number;
  bytesWritten: number;
}

/** Receiver asks for specific chunks again. */
export interface ChunkNackMessage {
  type: 'chunk-nack';
  fileId: number;
  seqs: number[];
}

/** Sender has pushed the last chunk. */
export interface FileCompleteMessage {
  type: 'file-complete';
  fileId: number;
}

/** Receiver has flushed everything to its sink. Ends the file's lifecycle. */
export interface FileDoneMessage {
  type: 'file-done';
  fileId: number;
  bytesWritten: number;
}

export interface PauseMessage {
  type: 'pause';
  batchId: string;
}

export interface ResumeMessage {
  type: 'resume';
  batchId: string;
  fileId: number;
  /** Receiver tells the sender where to pick up. */
  fromSeq: number;
}

export interface CancelMessage {
  type: 'cancel';
  batchId: string;
  fileId?: number;
  reason?: string;
}

export interface ErrorMessage {
  type: 'error';
  code: ErrorCode;
  fileId?: number;
  detail?: string;
}

export interface PingMessage {
  type: 'ping';
  t: number;
}

export interface PongMessage {
  type: 'pong';
  t: number;
}

export type ControlMessage =
  | HelloMessage
  | BatchOfferMessage
  | BatchAcceptMessage
  | BatchDeclineMessage
  | FileStartMessage
  | FileAckMessage
  | ChunkNackMessage
  | FileCompleteMessage
  | FileDoneMessage
  | PauseMessage
  | ResumeMessage
  | CancelMessage
  | ErrorMessage
  | PingMessage
  | PongMessage;

export type ControlMessageType = ControlMessage['type'];

export function encodeControl(message: ControlMessage): string {
  return JSON.stringify(message);
}

/**
 * Parse a control frame. Returns null rather than throwing — a peer sending
 * garbage should surface as a protocol error, not an unhandled rejection deep
 * inside an event handler.
 */
export function decodeControl(raw: string): ControlMessage | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof (parsed as { type?: unknown }).type !== 'string'
    ) {
      return null;
    }
    return parsed as ControlMessage;
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Binary data frames                                                         */
/* -------------------------------------------------------------------------- */

export const FrameKind = {
  FILE_CHUNK: 0x01,
} as const;

export type FrameKind = (typeof FrameKind)[keyof typeof FrameKind];

export interface ChunkFrame {
  kind: FrameKind;
  fileId: number;
  seq: number;
  payload: Uint8Array;
}

/**
 * Layout: [u8 kind][u32 fileId BE][u32 seq BE][payload...]
 *
 * Big-endian purely for readability when dumping frames during debugging;
 * both ends use DataView so host endianness never enters into it.
 */
export function encodeChunk(fileId: number, seq: number, payload: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(FRAME_HEADER_BYTES + payload.byteLength);
  const view = new DataView(buffer);
  view.setUint8(0, FrameKind.FILE_CHUNK);
  view.setUint32(1, fileId, false);
  view.setUint32(5, seq, false);
  new Uint8Array(buffer, FRAME_HEADER_BYTES).set(payload);
  return buffer;
}

export function decodeChunk(buffer: ArrayBuffer | Uint8Array): ChunkFrame | null {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.byteLength < FRAME_HEADER_BYTES) return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kind = view.getUint8(0);
  if (kind !== FrameKind.FILE_CHUNK) return null;

  return {
    kind: FrameKind.FILE_CHUNK,
    fileId: view.getUint32(1, false),
    seq: view.getUint32(5, false),
    // subarray, not slice: no copy on the hot path.
    payload: bytes.subarray(FRAME_HEADER_BYTES),
  };
}

/** Number of chunks a file of `size` bytes splits into. Zero-byte files still get one. */
export function chunkCount(size: number, chunkSize: number): number {
  if (size <= 0) return 1;
  return Math.ceil(size / chunkSize);
}
