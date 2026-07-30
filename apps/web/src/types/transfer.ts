import type { FileMeta } from '@dropbridge/protocol';

export type TransferDirection = 'send' | 'receive';

export type TransferStatus =
  | 'queued'
  | 'offered'
  | 'transferring'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'declined'
  | 'cancelled';

/** Statuses from which no further progress is possible. */
export const TERMINAL_STATUSES: TransferStatus[] = [
  'completed',
  'failed',
  'declined',
  'cancelled',
];

export function isTerminal(status: TransferStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

export type SinkKind = 'fsa' | 'opfs' | 'memory';

export interface SinkResult {
  /** True when the bytes already live where the user wanted them. */
  saved: boolean;
  /** Present when the file still needs an explicit download click. */
  url?: string;
  blob?: Blob;
}

/**
 * Where received bytes go.
 *
 * Three implementations sit behind this, picked at runtime by capability. The
 * transfer engine never learns which one it has — that is what lets the same
 * receive path serve a desktop streaming 10 GB to disk and an iPhone buffering
 * a 4 MB photo.
 */
export interface FileSink {
  readonly kind: SinkKind;
  write(chunk: Uint8Array): Promise<void>;
  close(): Promise<SinkResult>;
  abort(): Promise<void>;
}

export interface TransferItem {
  /** Client-side id, unique across the session. */
  id: string;
  /** Wire id, unique within the peer connection. */
  fileId: number;
  batchId: string;
  direction: TransferDirection;

  name: string;
  size: number;
  mime: string;
  relativePath?: string;

  status: TransferStatus;
  bytesTransferred: number;

  startedAt: number | null;
  completedAt: number | null;
  errorMessage?: string;

  /** Receive side only, once the sink has closed. */
  result?: SinkResult & { sinkKind: SinkKind };
}

/** A group of files offered together, accepted or declined as a unit. */
export interface TransferBatch {
  batchId: string;
  direction: TransferDirection;
  files: FileMeta[];
  totalBytes: number;
  /** The device that offered them, for the receive prompt. */
  fromDeviceName: string;
  receivedAt: number;
}

export interface TransferProgress {
  bytesTransferred: number;
  totalBytes: number;
  /** 0–1. */
  fraction: number;
  bytesPerSecond: number;
  /** Seconds, or null while still estimating. */
  etaSeconds: number | null;
}

export const EMPTY_PROGRESS: TransferProgress = {
  bytesTransferred: 0,
  totalBytes: 0,
  fraction: 0,
  bytesPerSecond: 0,
  etaSeconds: null,
};
