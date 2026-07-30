import {
  BUFFER_LOW_WATERMARK,
  CONTROL_CHANNEL,
  DATA_CHANNEL,
  type IceCandidatePayload,
  type SdpPayload,
  type Transport,
  type TransportEvents,
  type TransportKind,
  type TransportState,
} from '@dropbridge/protocol';
import { Emitter } from '../emitter';

export interface WebRtcTransportOptions {
  iceServers: RTCIceServer[];
  /** The joining device offers; the host answers. Assigned by the server. */
  initiator: boolean;
  sendDescription: (description: SdpPayload) => void;
  sendIce: (candidate: IceCandidatePayload) => void;
}

interface InternalEvents extends TransportEvents {
  /** Fires once both channels are open, carrying the negotiated path. */
  ready: (kind: TransportKind) => void;
  /** ICE gave up. The connection manager decides whether to fall back. */
  iceFailed: () => void;
}

/**
 * A WebRTC data-channel pair behind the shared Transport interface.
 *
 * Two channels rather than one: control frames are small JSON strings and data
 * frames are 64 KiB binaries. Splitting them means a burst of file chunks can
 * never delay a pause or cancel message sitting behind it in the same queue.
 *
 * Both are ordered and reliable, so the transfer engine can assume in-order
 * delivery and only has to handle a connection dying, not reordering.
 */
export class WebRtcTransport extends Emitter<InternalEvents> implements Transport {
  private pc: RTCPeerConnection;
  private control: RTCDataChannel | null = null;
  private data: RTCDataChannel | null = null;
  private currentState: TransportState = 'idle';
  private readonly options: WebRtcTransportOptions;

  /**
   * Candidates that arrive before the remote description is applied.
   * addIceCandidate throws in that window, and on a fast LAN the peer's
   * candidates routinely beat its answer.
   */
  private pendingCandidates: IceCandidatePayload[] = [];
  private remoteDescriptionSet = false;
  private openChannels = 0;
  private closed = false;

  constructor(options: WebRtcTransportOptions) {
    super();
    this.options = options;

    this.pc = new RTCPeerConnection({
      iceServers: options.iceServers,
      // A handful of candidates is plenty for a 1:1 link and keeps gathering fast.
      iceCandidatePoolSize: 4,
      bundlePolicy: 'max-bundle',
    });

    this.attachPeerHandlers();

    if (options.initiator) this.createChannels();
    else this.pc.ondatachannel = (event) => this.adoptChannel(event.channel);
  }

  get kind(): TransportKind {
    return this.selectedKind;
  }

  private selectedKind: TransportKind = 'webrtc-direct';

  get state(): TransportState {
    return this.currentState;
  }

  get bufferedAmount(): number {
    return this.data?.bufferedAmount ?? 0;
  }

  private attachPeerHandlers(): void {
    this.pc.onicecandidate = (event) => {
      if (!event.candidate) return;
      this.options.sendIce({
        candidate: event.candidate.candidate,
        sdpMid: event.candidate.sdpMid,
        sdpMLineIndex: event.candidate.sdpMLineIndex,
        usernameFragment: event.candidate.usernameFragment,
      });
    };

    this.pc.onconnectionstatechange = () => {
      switch (this.pc.connectionState) {
        case 'connecting':
          this.setState('connecting');
          break;
        case 'connected':
          void this.detectPath();
          break;
        case 'disconnected':
          // Not terminal — ICE often recovers on its own after a Wi-Fi blip.
          this.setState('reconnecting');
          break;
        case 'failed':
          this.setState('failed');
          this.emit('iceFailed');
          break;
        case 'closed':
          this.setState('closed');
          break;
        default:
          break;
      }
    };

    this.pc.oniceconnectionstatechange = () => {
      if (this.pc.iceConnectionState === 'failed') {
        // Chrome can restart ICE from here; give it one attempt before the
        // connection manager tears everything down for a relay fallback.
        try {
          this.pc.restartIce();
        } catch {
          this.emit('iceFailed');
        }
      }
    };
  }

  private createChannels(): void {
    const control = this.pc.createDataChannel(CONTROL_CHANNEL, { ordered: true });
    const data = this.pc.createDataChannel(DATA_CHANNEL, { ordered: true });
    this.adoptChannel(control);
    this.adoptChannel(data);
  }

  private adoptChannel(channel: RTCDataChannel): void {
    channel.binaryType = 'arraybuffer';

    if (channel.label === CONTROL_CHANNEL) {
      this.control = channel;
      channel.onmessage = (event) => {
        if (typeof event.data === 'string') this.emit('control', event.data);
      };
    } else if (channel.label === DATA_CHANNEL) {
      this.data = channel;
      channel.bufferedAmountLowThreshold = BUFFER_LOW_WATERMARK;
      channel.onbufferedamountlow = () => this.emit('drain');
      channel.onmessage = (event) => {
        if (event.data instanceof ArrayBuffer) this.emit('data', event.data);
      };
    } else {
      // Unknown label: close it rather than leave a channel we never read.
      channel.close();
      return;
    }

    channel.onopen = () => {
      this.openChannels += 1;
      // Only report connected once *both* channels are usable — sending a file
      // offer over a control channel whose data sibling is still opening would
      // strand the transfer.
      if (this.openChannels === 2) {
        this.setState('connected');
        this.emit('ready', this.selectedKind);
      }
    };

    channel.onclose = () => {
      this.openChannels = Math.max(0, this.openChannels - 1);
      if (!this.closed && this.currentState === 'connected') this.setState('reconnecting');
    };

    channel.onerror = (event) => {
      const error = (event as RTCErrorEvent).error;
      // Firing on a channel closed by a deliberate teardown is noise.
      if (this.closed) return;
      this.emit('error', new Error(error?.message ?? 'Data channel error'));
    };
  }

  /**
   * Reads the selected candidate pair to tell a direct link from a TURN-relayed
   * one. Purely informational — it drives the badge in the UI so someone can
   * see why a transfer is slower than they expected.
   */
  private async detectPath(): Promise<void> {
    try {
      const stats = await this.pc.getStats();
      let relayed = false;

      // `RTCIceCandidateStats` is not in the DOM lib, so the shape we read is
      // declared locally rather than asserted onto RTCIceCandidate (which has
      // no candidateType field at all).
      type CandidateStats = { candidateType?: string };

      stats.forEach((report) => {
        if (report.type === 'candidate-pair' && report.state === 'succeeded') {
          const local = stats.get(report.localCandidateId) as CandidateStats | undefined;
          const remote = stats.get(report.remoteCandidateId) as CandidateStats | undefined;
          if (local?.candidateType === 'relay' || remote?.candidateType === 'relay') relayed = true;
        }
      });

      this.selectedKind = relayed ? 'webrtc-relay' : 'webrtc-direct';
    } catch {
      /* Stats are advisory; keep the default. */
    }

    if (this.openChannels === 2) this.setState('connected');
  }

  /** Called by the initiator to start negotiation. */
  async createOffer(): Promise<void> {
    this.setState('connecting');
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    this.options.sendDescription({ type: 'offer', sdp: offer.sdp ?? '' });
  }

  /** Applies a description from the peer, answering if it was an offer. */
  async acceptDescription(description: SdpPayload): Promise<void> {
    await this.pc.setRemoteDescription({ type: description.type, sdp: description.sdp });
    this.remoteDescriptionSet = true;

    // Flush anything that arrived while we were still without a remote description.
    const queued = this.pendingCandidates.splice(0);
    for (const candidate of queued) await this.safeAddCandidate(candidate);

    if (description.type === 'offer') {
      const answer = await this.pc.createAnswer();
      await this.pc.setLocalDescription(answer);
      this.options.sendDescription({ type: 'answer', sdp: answer.sdp ?? '' });
    }
  }

  async addIceCandidate(candidate: IceCandidatePayload): Promise<void> {
    if (!this.remoteDescriptionSet) {
      this.pendingCandidates.push(candidate);
      return;
    }
    await this.safeAddCandidate(candidate);
  }

  private async safeAddCandidate(candidate: IceCandidatePayload): Promise<void> {
    try {
      await this.pc.addIceCandidate({
        candidate: candidate.candidate,
        sdpMid: candidate.sdpMid ?? undefined,
        sdpMLineIndex: candidate.sdpMLineIndex ?? undefined,
        usernameFragment: candidate.usernameFragment ?? undefined,
      });
    } catch {
      // A rejected candidate is normal — the others still get a chance.
    }
  }

  sendControl(raw: string): void {
    if (this.control?.readyState !== 'open') {
      this.emit('error', new Error('Control channel is not open'));
      return;
    }
    this.control.send(raw);
  }

  sendData(buffer: ArrayBuffer): void {
    if (this.data?.readyState !== 'open') {
      this.emit('error', new Error('Data channel is not open'));
      return;
    }
    this.data.send(buffer);
  }

  private setState(state: TransportState): void {
    if (this.currentState === state) return;
    this.currentState = state;
    this.emit('state', state);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;

    this.control?.close();
    this.data?.close();
    this.pc.onicecandidate = null;
    this.pc.onconnectionstatechange = null;
    this.pc.oniceconnectionstatechange = null;
    this.pc.ondatachannel = null;
    this.pc.close();

    this.setState('closed');
    this.removeAllListeners();
  }
}
