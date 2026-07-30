/**
 * Protocol-wide constants shared by the web client and the signalling server.
 *
 * Anything in here is part of the compatibility surface: changing a value means
 * bumping PROTOCOL_VERSION, because two peers running different builds negotiate
 * against it during the `hello` handshake.
 */

export const PROTOCOL_VERSION = 1;

/** Length of the human-typed pairing code. */
export const PAIRING_CODE_LENGTH = 6;

/** Rooms self-destruct this long after creation if never used. */
export const DEFAULT_ROOM_TTL_MS = 10 * 60 * 1000;

/** A room is a strict 1:1 channel — a third socket is rejected. */
export const MAX_PEERS_PER_ROOM = 2;

/**
 * Chunk sizing.
 *
 * 16 KiB is the largest SCTP message every browser has always accepted without
 * fragmentation quirks, so it is the floor we can always fall back to. Modern
 * engines handle 64 KiB comfortably and it roughly quadruples throughput, so we
 * advertise that and take the minimum of what both peers offer.
 */
export const MIN_CHUNK_SIZE = 16 * 1024;
export const DEFAULT_CHUNK_SIZE = 64 * 1024;
export const MAX_CHUNK_SIZE = 256 * 1024;

/**
 * Sender backpressure watermarks (bytes queued in the data channel).
 *
 * The sender stops filling the channel at HIGH and resumes on the
 * `bufferedamountlow` event at LOW. Without this a multi-GB file is read into
 * memory faster than SCTP can drain it and the tab dies.
 */
export const BUFFER_HIGH_WATERMARK = 8 * 1024 * 1024;
export const BUFFER_LOW_WATERMARK = 1 * 1024 * 1024;

/** Receiver sends a cumulative ACK at most this often, to avoid ACK flooding. */
export const ACK_INTERVAL_CHUNKS = 256;
export const ACK_INTERVAL_MS = 500;

/**
 * End-to-end flow control: how far the sender may run ahead of the last chunk
 * the receiver confirmed writing.
 *
 * Transport-level backpressure only bounds the *network* buffer. If the
 * receiver's disk is slower than the link — common when a phone writes to OPFS
 * while pulling from fast Wi-Fi — chunks would otherwise pile up in the
 * receiver's write queue until the tab dies. At 64 KiB chunks this window is
 * 128 MB, large enough to keep a fast link saturated and small enough to be
 * survivable on a phone.
 */
export const MAX_UNACKED_CHUNKS = 2048;

/** How long the sender waits for progress before declaring the transfer stalled. */
export const STALL_TIMEOUT_MS = 30_000;

/** ICE gathering / connection budget before we consider falling back to relay. */
export const ICE_CONNECT_TIMEOUT_MS = 12_000;

/** Reconnect backoff for the signalling socket. */
export const RECONNECT_BASE_DELAY_MS = 500;
export const RECONNECT_MAX_DELAY_MS = 10_000;

/** Binary frame header: [u8 kind][u32 fileId][u32 seq] */
export const FRAME_HEADER_BYTES = 9;

/** Data-channel labels. Also used as relay envelope tags. */
export const CONTROL_CHANNEL = 'db-control';
export const DATA_CHANNEL = 'db-data';

/**
 * Files above this size cannot be buffered in memory on the receiving side.
 * Used to warn the user when only the in-memory sink is available.
 */
export const MEMORY_SINK_WARN_BYTES = 1024 * 1024 * 1024;

/**
 * Negotiate the chunk size two peers will use: the smaller of what each side
 * advertised, clamped into the supported range.
 */
export function negotiateChunkSize(local: number, remote: number): number {
  const agreed = Math.min(local, remote);
  if (!Number.isFinite(agreed) || agreed < MIN_CHUNK_SIZE) return MIN_CHUNK_SIZE;
  if (agreed > MAX_CHUNK_SIZE) return MAX_CHUNK_SIZE;
  return agreed;
}
