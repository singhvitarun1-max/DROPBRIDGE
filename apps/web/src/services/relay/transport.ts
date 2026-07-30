import {
  BUFFER_HIGH_WATERMARK,
  BUFFER_LOW_WATERMARK,
  type Transport,
  type TransportEvents,
  type TransportKind,
  type TransportState,
} from '@dropbridge/protocol';
import { Emitter } from '../emitter';
import type { SignalClient } from '../socket/client';

/**
 * Last-resort transport: file bytes ride the signalling socket.
 *
 * This exists because WebRTC genuinely cannot connect on some networks —
 * symmetric NAT, restrictive corporate firewalls, certain mobile carriers — and
 * without it those users simply cannot transfer anything.
 *
 * The server forwards each frame to the other socket and forgets it: nothing is
 * queued, buffered or written to disk. The privacy trade-off is real and
 * documented, which is why the path is opt-out in settings and only ever
 * engaged after a direct connection has demonstrably failed.
 */
export class RelayTransport extends Emitter<TransportEvents> implements Transport {
  readonly kind: TransportKind = 'server-relay';

  private readonly signal: SignalClient;
  private readonly unsubscribers: Array<() => void> = [];
  private currentState: TransportState = 'idle';
  private inFlight = 0;
  private drainTimer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;

  constructor(signal: SignalClient) {
    super();
    this.signal = signal;

    this.unsubscribers.push(
      signal.on('relay:control', (raw) => this.emit('control', raw)),
      signal.on('relay:data', (buffer) => this.emit('data', buffer)),
      signal.on('status', (status) => {
        if (status === 'connected') this.setState('connected');
        else if (status === 'reconnecting') this.setState('reconnecting');
        else if (status === 'disconnected') this.setState('closed');
      }),
    );

    this.setState(signal.isConnected ? 'connected' : 'connecting');
  }

  get state(): TransportState {
    return this.currentState;
  }

  /**
   * Socket.IO gives no real send-buffer figure, so this is an approximation:
   * bytes handed over since the last drain tick. It is enough for the sender's
   * watermark logic, which only needs *a* backpressure signal, not an exact one.
   */
  get bufferedAmount(): number {
    return this.inFlight;
  }

  sendControl(raw: string): void {
    if (this.closed) return;
    this.signal.sendRelayControl(raw);
  }

  sendData(buffer: ArrayBuffer): void {
    if (this.closed) return;

    this.signal.sendRelayData(buffer);
    this.inFlight += buffer.byteLength;

    if (this.inFlight >= BUFFER_HIGH_WATERMARK) this.scheduleDrain();
  }

  /**
   * Emulates `bufferedamountlow`.
   *
   * Without a drain event the sender would stall forever once it hit the high
   * watermark, because nothing else ever lowers `inFlight`. The timer models
   * the socket getting a chance to flush between macrotasks.
   */
  private scheduleDrain(): void {
    if (this.drainTimer) return;

    this.drainTimer = setTimeout(() => {
      this.drainTimer = null;
      this.inFlight = Math.max(0, this.inFlight - BUFFER_HIGH_WATERMARK + BUFFER_LOW_WATERMARK);
      if (this.inFlight < BUFFER_LOW_WATERMARK) {
        this.inFlight = 0;
        this.emit('drain');
      } else {
        this.scheduleDrain();
      }
    }, 25);
  }

  private setState(state: TransportState): void {
    if (this.currentState === state) return;
    this.currentState = state;
    this.emit('state', state);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;

    if (this.drainTimer) clearTimeout(this.drainTimer);
    for (const off of this.unsubscribers) off();
    this.setState('closed');
    this.removeAllListeners();
  }
}
