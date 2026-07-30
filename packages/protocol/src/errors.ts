/**
 * Every user-visible failure in DropBridge maps to one of these codes.
 *
 * The server never returns a free-form message to the client — it returns a code
 * and the client renders the copy. That keeps the server from leaking internals
 * and keeps error copy translatable in one place.
 */
export const ErrorCode = {
  INVALID_CODE: 'INVALID_CODE',
  ROOM_FULL: 'ROOM_FULL',
  ROOM_EXPIRED: 'ROOM_EXPIRED',
  NOT_IN_ROOM: 'NOT_IN_ROOM',
  RATE_LIMITED: 'RATE_LIMITED',
  BAD_PAYLOAD: 'BAD_PAYLOAD',
  PEER_UNAVAILABLE: 'PEER_UNAVAILABLE',
  RELAY_DISABLED: 'RELAY_DISABLED',
  CONNECTION_LOST: 'CONNECTION_LOST',
  TRANSFER_INTERRUPTED: 'TRANSFER_INTERRUPTED',
  TRANSFER_DECLINED: 'TRANSFER_DECLINED',
  TRANSFER_CANCELLED: 'TRANSFER_CANCELLED',
  SINK_UNAVAILABLE: 'SINK_UNAVAILABLE',
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
  PROTOCOL_MISMATCH: 'PROTOCOL_MISMATCH',
  STALLED: 'STALLED',
  INTERNAL: 'INTERNAL',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

/** Default English copy. The web app can override these per locale. */
export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  INVALID_CODE: 'That pairing code is not valid. Check the digits and try again.',
  ROOM_FULL: 'This room already has two devices connected.',
  ROOM_EXPIRED: 'This pairing code has expired. Generate a new one.',
  NOT_IN_ROOM: 'You are not connected to a room any more.',
  RATE_LIMITED: 'Too many attempts. Wait a moment and try again.',
  BAD_PAYLOAD: 'The other device sent something we could not read.',
  PEER_UNAVAILABLE: 'The other device is no longer reachable.',
  RELAY_DISABLED: 'A direct connection failed and relay fallback is turned off.',
  CONNECTION_LOST: 'Connection lost. Trying to reconnect…',
  TRANSFER_INTERRUPTED: 'The transfer was interrupted before it finished.',
  TRANSFER_DECLINED: 'The other device declined the transfer.',
  TRANSFER_CANCELLED: 'The transfer was cancelled.',
  SINK_UNAVAILABLE: 'This browser cannot save a file that large. Try a desktop browser.',
  FILE_TOO_LARGE: 'This file is too large for the available storage on this device.',
  PROTOCOL_MISMATCH: 'The other device is running an incompatible version of DropBridge.',
  STALLED: 'The transfer stopped making progress and timed out.',
  INTERNAL: 'Something went wrong. Please try again.',
};

/** An error carrying a stable, translatable code across the wire. */
export class ProtocolError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message?: string) {
    super(message ?? ERROR_MESSAGES[code]);
    this.name = 'ProtocolError';
    this.code = code;
  }
}

export function messageForCode(code: string): string {
  return ERROR_MESSAGES[code as ErrorCode] ?? ERROR_MESSAGES.INTERNAL;
}
