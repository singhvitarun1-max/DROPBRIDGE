/**
 * The seam between "how bytes move" and "what the bytes mean".
 *
 * Everything above this interface — the transfer engine, the queue, the UI —
 * is written once and never learns whether it is running over a direct WebRTC
 * data channel, a TURN-relayed one, or the server's WebSocket fallback.
 *
 * It is also the extension point for the roadmap items (chat, clipboard, text
 * sharing): they are new control messages over an existing transport, not new
 * plumbing.
 */

export type TransportKind = 'webrtc-direct' | 'webrtc-relay' | 'server-relay';

export type TransportState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'closed'
  | 'failed';

export interface TransportEvents {
  /** A JSON control frame arrived. */
  control: (raw: string) => void;
  /** A binary data frame arrived. */
  data: (buffer: ArrayBuffer) => void;
  state: (state: TransportState) => void;
  /** Buffered bytes dropped below the low watermark — safe to send more. */
  drain: () => void;
  error: (error: Error) => void;
}

export interface Transport {
  readonly kind: TransportKind;
  readonly state: TransportState;

  /** Bytes currently queued and not yet handed to the network. */
  readonly bufferedAmount: number;

  sendControl(raw: string): void;
  sendData(buffer: ArrayBuffer): void;

  on<E extends keyof TransportEvents>(event: E, handler: TransportEvents[E]): () => void;

  close(): void;
}
