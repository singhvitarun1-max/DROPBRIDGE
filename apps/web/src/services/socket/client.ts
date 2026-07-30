import { io, type Socket } from 'socket.io-client';
import {
  ErrorCode,
  RECONNECT_BASE_DELAY_MS,
  RECONNECT_MAX_DELAY_MS,
  type Ack,
  type ClientToServerEvents,
  type DeviceInfo,
  type IceCandidatePayload,
  type PeerInfo,
  type RoomCreateResult,
  type RoomJoinResult,
  type SdpPayload,
  type ServerToClientEvents,
} from '@dropbridge/protocol';
import { Emitter } from '../emitter';

export type SignalStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'error';

interface SignalClientEvents {
  status: (status: SignalStatus) => void;
  'peer:joined': (peer: PeerInfo) => void;
  'peer:left': (data: { peerId: string; reason: 'disconnect' | 'leave' }) => void;
  'peer:renamed': (data: { peerId: string; device: DeviceInfo }) => void;
  'signal:description': (data: { from: string; description: SdpPayload }) => void;
  'signal:ice': (data: { from: string; candidate: IceCandidatePayload }) => void;
  'relay:activated': (data: { reason: 'ice-failed' | 'ice-timeout' | 'manual' }) => void;
  'relay:control': (raw: string) => void;
  'relay:data': (buffer: ArrayBuffer) => void;
  'room:expired': () => void;
  error: (code: ErrorCode) => void;
}

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const ACK_TIMEOUT_MS = 10_000;

/**
 * Typed wrapper around the signalling socket.
 *
 * Owns exactly one concern: talking to the server. It knows nothing about
 * WebRTC or about files — the peer connection subscribes to its events and the
 * relay transport borrows its send methods. That separation is what lets the
 * transport layer swap between direct and relayed without either side knowing.
 */
export class SignalClient extends Emitter<SignalClientEvents> {
  private socket: ClientSocket | null = null;
  private currentStatus: SignalStatus = 'idle';
  private readonly url: string;

  constructor(url: string) {
    super();
    this.url = url;
  }

  get status(): SignalStatus {
    return this.currentStatus;
  }

  get id(): string | null {
    return this.socket?.id ?? null;
  }

  get isConnected(): boolean {
    return this.socket?.connected ?? false;
  }

  connect(): void {
    if (this.socket) return;

    this.setStatus('connecting');

    this.socket = io(this.url, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: RECONNECT_BASE_DELAY_MS,
      reconnectionDelayMax: RECONNECT_MAX_DELAY_MS,
      reconnectionAttempts: Number.POSITIVE_INFINITY,
      timeout: 12_000,
      autoConnect: true,
    });

    this.bind(this.socket);
  }

  private bind(socket: ClientSocket): void {
    socket.on('connect', () => this.setStatus('connected'));

    socket.on('disconnect', (reason) => {
      // An explicit local disconnect is terminal; anything else means
      // socket.io is already retrying underneath us.
      this.setStatus(reason === 'io client disconnect' ? 'disconnected' : 'reconnecting');
    });

    socket.io.on('reconnect_attempt', () => this.setStatus('reconnecting'));
    socket.io.on('reconnect', () => this.setStatus('connected'));
    socket.on('connect_error', () => {
      if (this.currentStatus !== 'reconnecting') this.setStatus('error');
    });

    socket.on('peer:joined', (peer) => this.emit('peer:joined', peer));
    socket.on('peer:left', (data) => this.emit('peer:left', data));
    socket.on('peer:renamed', (data) => this.emit('peer:renamed', data));
    socket.on('signal:description', (data) => this.emit('signal:description', data));
    socket.on('signal:ice', (data) => this.emit('signal:ice', data));
    socket.on('relay:activated', (data) => this.emit('relay:activated', data));
    socket.on('relay:control', (raw) => this.emit('relay:control', raw));
    socket.on('relay:data', (buffer) => this.emit('relay:data', toArrayBuffer(buffer)));
    socket.on('room:expired', () => this.emit('room:expired'));
    socket.on('server:error', ({ code }) => this.emit('error', code));
  }

  private setStatus(status: SignalStatus): void {
    if (this.currentStatus === status) return;
    this.currentStatus = status;
    this.emit('status', status);
  }

  /**
   * Emit with an acknowledgement, rejecting on a server error code or timeout.
   *
   * Every call site cares about the outcome, so surfacing failures as rejected
   * promises keeps the UI logic linear instead of callback-shaped.
   */
  private request<T>(event: string, payload?: unknown): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const socket = this.socket;
      if (!socket?.connected) {
        reject(new SignalError(ErrorCode.CONNECTION_LOST));
        return;
      }

      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new SignalError(ErrorCode.CONNECTION_LOST));
      }, ACK_TIMEOUT_MS);

      const handle = (response: Ack<T>) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);

        if (response?.ok) resolve(response.data);
        else reject(new SignalError(response?.code ?? ErrorCode.INTERNAL));
      };

      // `.bind(socket)` is load-bearing: socket.io's `emit` reads `this.io._opts`,
      // so calling it through a detached reference throws immediately.
      const emit = socket.emit.bind(socket) as unknown as (
        e: string,
        ...args: unknown[]
      ) => void;

      if (payload === undefined) emit(event, handle);
      else emit(event, payload, handle);
    });
  }

  createRoom(device: DeviceInfo): Promise<RoomCreateResult> {
    return this.request<RoomCreateResult>('room:create', { device });
  }

  joinRoom(code: string, device: DeviceInfo): Promise<RoomJoinResult> {
    return this.request<RoomJoinResult>('room:join', { code, device });
  }

  leaveRoom(): Promise<null> {
    return this.request<null>('room:leave');
  }

  rename(device: DeviceInfo): void {
    this.socket?.emit('room:rename', { device });
  }

  sendDescription(description: SdpPayload): void {
    this.socket?.emit('signal:description', description);
  }

  sendIce(candidate: IceCandidatePayload): void {
    this.socket?.emit('signal:ice', candidate);
  }

  activateRelay(reason: 'ice-failed' | 'ice-timeout' | 'manual'): Promise<null> {
    return this.request<null>('relay:activate', { reason });
  }

  sendRelayControl(raw: string): void {
    this.socket?.emit('relay:control', raw);
  }

  sendRelayData(buffer: ArrayBuffer): void {
    this.socket?.emit('relay:data', buffer);
  }

  disconnect(): void {
    this.socket?.disconnect();
    this.socket?.removeAllListeners();
    this.socket = null;
    this.setStatus('disconnected');
  }

  destroy(): void {
    this.disconnect();
    this.removeAllListeners();
  }
}

/** Carries a protocol ErrorCode so the UI can render translated copy. */
export class SignalError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode) {
    super(code);
    this.name = 'SignalError';
    this.code = code;
  }
}

function toArrayBuffer(input: ArrayBuffer | Uint8Array): ArrayBuffer {
  if (input instanceof ArrayBuffer) return input;
  return input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength) as ArrayBuffer;
}
