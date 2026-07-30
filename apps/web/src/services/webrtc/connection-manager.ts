import {
  ErrorCode,
  ICE_CONNECT_TIMEOUT_MS,
  type Transport,
  type TransportKind,
  type TransportState,
} from '@dropbridge/protocol';
import { Emitter } from '../emitter';
import { RelayTransport } from '../relay/transport';
import type { SignalClient } from '../socket/client';
import { WebRtcTransport } from './peer';

interface ConnectionManagerEvents {
  /** A transport is open and usable. Fired again if we fall back to relay. */
  transport: (transport: Transport, kind: TransportKind) => void;
  state: (state: TransportState) => void;
  /** We gave up on WebRTC and switched to the server relay. */
  fellBack: (reason: 'ice-failed' | 'ice-timeout' | 'manual') => void;
  error: (code: ErrorCode) => void;
}

export interface ConnectionManagerOptions {
  signal: SignalClient;
  iceServers: RTCIceServer[];
  /** Assigned by the server: the joining device offers. */
  initiator: boolean;
  /** When false, an ICE failure is terminal instead of falling back. */
  allowRelayFallback: boolean;
}

/**
 * Decides *how* the two devices talk, and hides that decision from everything
 * above it.
 *
 * The escalation is: direct P2P → TURN (if configured, handled inside ICE) →
 * server relay. Each step is only taken after the previous one has actually
 * failed, so the common case pays nothing for the fallbacks existing.
 */
export class ConnectionManager extends Emitter<ConnectionManagerEvents> {
  private readonly options: ConnectionManagerOptions;
  private readonly unsubscribers: Array<() => void> = [];

  private webrtc: WebRtcTransport | null = null;
  private relay: RelayTransport | null = null;
  private active: Transport | null = null;
  private iceTimer: ReturnType<typeof setTimeout> | null = null;
  private fellBack = false;
  private closed = false;

  constructor(options: ConnectionManagerOptions) {
    super();
    this.options = options;

    const { signal } = options;
    this.unsubscribers.push(
      signal.on('signal:description', ({ description }) => {
        void this.webrtc?.acceptDescription(description).catch(() => {
          this.emit('error', ErrorCode.INTERNAL);
        });
      }),
      signal.on('signal:ice', ({ candidate }) => {
        void this.webrtc?.addIceCandidate(candidate);
      }),
      // Either side can trigger the switch; both must follow it.
      signal.on('relay:activated', ({ reason }) => this.switchToRelay(reason)),
    );
  }

  get transport(): Transport | null {
    return this.active;
  }

  get kind(): TransportKind | null {
    return this.active?.kind ?? null;
  }

  start(): void {
    if (this.closed) return;

    const transport = new WebRtcTransport({
      iceServers: this.options.iceServers,
      initiator: this.options.initiator,
      sendDescription: (description) => this.options.signal.sendDescription(description),
      sendIce: (candidate) => this.options.signal.sendIce(candidate),
    });

    this.webrtc = transport;

    transport.on('ready', (kind) => {
      this.clearIceTimer();
      this.active = transport;
      this.emit('transport', transport, kind);
    });

    transport.on('state', (state) => {
      if (this.active === transport) this.emit('state', state);
    });

    transport.on('iceFailed', () => this.handleIceFailure('ice-failed'));

    // A hung negotiation looks identical to a working one until this fires:
    // ICE can sit in "checking" indefinitely on a network that will never
    // connect, and without a deadline the user just watches a spinner.
    this.iceTimer = setTimeout(() => {
      if (transport.state !== 'connected') this.handleIceFailure('ice-timeout');
    }, ICE_CONNECT_TIMEOUT_MS);

    if (this.options.initiator) {
      void transport.createOffer().catch(() => this.emit('error', ErrorCode.INTERNAL));
    }
  }

  private handleIceFailure(reason: 'ice-failed' | 'ice-timeout'): void {
    if (this.closed || this.fellBack) return;
    this.clearIceTimer();

    if (!this.options.allowRelayFallback) {
      this.emit('error', ErrorCode.RELAY_DISABLED);
      return;
    }

    // Ask the server to flip both peers. The actual switch happens in the
    // `relay:activated` handler so that whichever side noticed first, the two
    // end up on the same transport.
    void this.options.signal.activateRelay(reason).catch(() => {
      this.emit('error', ErrorCode.PEER_UNAVAILABLE);
    });
  }

  private switchToRelay(reason: 'ice-failed' | 'ice-timeout' | 'manual'): void {
    if (this.closed || this.fellBack) return;
    this.fellBack = true;
    this.clearIceTimer();

    this.webrtc?.close();
    this.webrtc = null;

    const relay = new RelayTransport(this.options.signal);
    this.relay = relay;
    this.active = relay;

    relay.on('state', (state) => this.emit('state', state));

    this.emit('fellBack', reason);
    this.emit('transport', relay, relay.kind);
  }

  /** Lets the user force the relay path from the UI when P2P is misbehaving. */
  forceRelay(): void {
    if (!this.options.allowRelayFallback) {
      this.emit('error', ErrorCode.RELAY_DISABLED);
      return;
    }
    void this.options.signal.activateRelay('manual');
  }

  private clearIceTimer(): void {
    if (this.iceTimer) {
      clearTimeout(this.iceTimer);
      this.iceTimer = null;
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;

    this.clearIceTimer();
    for (const off of this.unsubscribers) off();
    this.webrtc?.close();
    this.relay?.close();
    this.webrtc = null;
    this.relay = null;
    this.active = null;
    this.removeAllListeners();
  }
}
