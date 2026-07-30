import type { DeviceInfo, TransportKind } from '@dropbridge/protocol';

/**
 * The single status the UI renders.
 *
 * Deliberately one flat union rather than a product of socket-state and
 * peer-state: the user does not care which layer is unhealthy, only what is
 * happening and whether they need to do something.
 */
export type ConnectionPhase =
  | 'idle'
  | 'connecting'
  | 'searching'
  | 'pairing'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'error';

export interface ConnectionCopy {
  label: string;
  hint: string;
}

export const PHASE_COPY: Record<ConnectionPhase, ConnectionCopy> = {
  idle: { label: 'Ready', hint: 'Choose how you want to pair.' },
  connecting: { label: 'Connecting…', hint: 'Reaching the pairing service.' },
  searching: { label: 'Searching…', hint: 'Waiting for the other device to join.' },
  pairing: { label: 'Connecting…', hint: 'Setting up a direct link between the devices.' },
  connected: { label: 'Connected', hint: 'Ready to transfer.' },
  reconnecting: { label: 'Reconnecting…', hint: 'The link dropped. Trying to restore it.' },
  disconnected: { label: 'Disconnected', hint: 'The other device left.' },
  error: { label: 'Connection failed', hint: 'Something went wrong. Try pairing again.' },
};

export interface RoomState {
  roomId: string;
  code: string;
  selfId: string;
  expiresAt: number;
  /** True for the device that created the room. */
  isHost: boolean;
}

export interface PeerState {
  id: string;
  device: DeviceInfo;
  joinedAt: number;
}

export interface LinkQuality {
  kind: TransportKind | null;
  /** Round-trip time in ms over the control channel, null until measured. */
  rttMs: number | null;
}
