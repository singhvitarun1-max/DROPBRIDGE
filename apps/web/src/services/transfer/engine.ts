import {
  ACK_INTERVAL_CHUNKS,
  ACK_INTERVAL_MS,
  BUFFER_HIGH_WATERMARK,
  DEFAULT_CHUNK_SIZE,
  MAX_UNACKED_CHUNKS,
  MIN_CHUNK_SIZE,
  PROTOCOL_VERSION,
  STALL_TIMEOUT_MS,
  decodeChunk,
  decodeControl,
  encodeChunk,
  encodeControl,
  negotiateChunkSize,
  type ControlMessage,
  type FileMeta,
  type Transport,
} from '@dropbridge/protocol';
import { uid } from '@/lib/utils';
import { Emitter } from '../emitter';
import { createSink } from '../storage/sinks';
import { FileChunker, relativePathOf } from './chunker';
import type { FileSink, TransferBatch, TransferItem, TransferStatus } from '@/types/transfer';

interface EngineEvents {
  /** An incoming batch needs an accept/decline decision. */
  offer: (batch: TransferBatch) => void;
  /** An item was created or its status changed. */
  item: (item: TransferItem) => void;
  /** High-frequency byte counter. Consumers must throttle their own renders. */
  progress: (fileId: number, direction: 'send' | 'receive', bytes: number) => void;
  complete: (item: TransferItem) => void;
  failure: (fileId: number | null, message: string) => void;
  /** The peer completed its handshake; carries the negotiated chunk size. */
  handshake: (chunkSize: number) => void;
}

interface SendState {
  item: TransferItem;
  file: File;
  chunker: FileChunker;
  /** Highest sequence the receiver has confirmed written. */
  ackedSeq: number;
  cancelled: boolean;
}

interface ReceiveState {
  item: TransferItem;
  sink: FileSink | null;
  /**
   * Resolves once the sink exists.
   *
   * Creating a sink is async (it opens a file handle), but data frames start
   * arriving the instant the sender sees `file-start` go out. Without something
   * to await, every chunk that beats the handle is lost.
   */
  sinkReady: Promise<FileSink | null> | null;
  /**
   * Serialises writes. `onData` fires synchronously from the transport, so
   * without a chain two awaited writes can interleave and land out of order.
   */
  writeChain: Promise<void>;
  expectedSeq: number;
  totalChunks: number;
  lastAckAt: number;
  chunksSinceAck: number;
  bytesWritten: number;
  failed: boolean;
  /**
   * The sender has emitted `file-complete`.
   *
   * That message does NOT mean the data has arrived. Control and data ride
   * separate SCTP streams with no ordering guarantee between them, so
   * `file-complete` routinely overtakes the last chunks still in flight.
   * Completion is decided by the chunk count, never by this flag alone.
   */
  senderFinished: boolean;
  finalising: boolean;
  stallTimer: ReturnType<typeof setTimeout> | null;
}

interface BatchState {
  batchId: string;
  fileIds: number[];
  paused: boolean;
  /** Resolves when the peer accepts; rejects when it declines. */
  decision?: { resolve: (ids: number[]) => void; reject: (reason: Error) => void };
}

/**
 * Moves files across a Transport.
 *
 * Knows nothing about WebRTC, sockets or React. It receives an already-open
 * Transport and speaks the protocol over it, which is what lets the exact same
 * engine run over a direct data channel or the server relay.
 */
export class TransferEngine extends Emitter<EngineEvents> {
  private readonly transport: Transport;
  private readonly unsubscribers: Array<() => void> = [];

  private readonly sends = new Map<number, SendState>();
  private readonly receives = new Map<number, ReceiveState>();
  private readonly batches = new Map<string, BatchState>();
  /** Offers waiting on a local accept/decline. */
  private readonly pendingOffers = new Map<string, FileMeta[]>();

  private chunkSize = DEFAULT_CHUNK_SIZE;
  private nextFileId = 1;
  /** Save targets captured during the Accept gesture, consumed on file-start. */
  private pendingSaveHandles: Map<number, FileSystemFileHandle> | null = null;
  private peerName = 'the other device';
  private closed = false;

  /** Resolvers for the backpressure gate; released on `drain`. */
  private drainWaiters: Array<() => void> = [];
  /** Resolvers for the pause gate, keyed by batch. */
  private readonly pauseWaiters = new Map<string, Array<() => void>>();

  constructor(transport: Transport, peerName?: string) {
    super();
    this.transport = transport;
    if (peerName) this.peerName = peerName;

    this.unsubscribers.push(
      transport.on('control', (raw) => this.onControl(raw)),
      transport.on('data', (buffer) => void this.onData(buffer)),
      transport.on('drain', () => this.releaseDrain()),
      transport.on('state', (state) => {
        if (state === 'closed' || state === 'failed') this.failAllActive('The connection was lost.');
      }),
    );

    this.sendControl({
      type: 'hello',
      protocolVersion: PROTOCOL_VERSION,
      maxChunkSize: preferredChunkSize(),
      device: { name: peerName ?? '', platform: '' },
      capabilities: ['pause', 'resume', 'nack'],
    });
  }

  /* ---------------------------------------------------------------------- */
  /* Outgoing                                                               */
  /* ---------------------------------------------------------------------- */

  /**
   * Offers a set of files and, once accepted, sends them one after another.
   *
   * Serial rather than parallel on purpose: the link is the bottleneck, so
   * interleaving files would not go faster and would make per-file progress,
   * ETA and resume dramatically harder to reason about.
   */
  async sendFiles(files: File[]): Promise<string> {
    const batchId = uid('batch');
    const metas: FileMeta[] = [];
    const states: SendState[] = [];

    for (const file of files) {
      const fileId = this.nextFileId++;
      const meta: FileMeta = {
        fileId,
        name: file.name,
        size: file.size,
        mime: file.type || 'application/octet-stream',
        lastModified: file.lastModified,
        ...(relativePathOf(file) ? { relativePath: relativePathOf(file) } : {}),
      };

      const item: TransferItem = {
        id: uid('tx'),
        fileId,
        batchId,
        direction: 'send',
        name: file.name,
        size: file.size,
        mime: meta.mime,
        relativePath: meta.relativePath,
        status: 'offered',
        bytesTransferred: 0,
        startedAt: null,
        completedAt: null,
      };

      const state: SendState = {
        item,
        file,
        chunker: new FileChunker(file, this.chunkSize),
        ackedSeq: -1,
        cancelled: false,
      };

      this.sends.set(fileId, state);
      metas.push(meta);
      states.push(state);
      this.emit('item', item);
    }

    const batch: BatchState = { batchId, fileIds: metas.map((m) => m.fileId), paused: false };
    this.batches.set(batchId, batch);

    const accepted = new Promise<number[]>((resolve, reject) => {
      batch.decision = { resolve, reject };
    });

    this.sendControl({
      type: 'batch-offer',
      batchId,
      files: metas,
      totalBytes: metas.reduce((sum, m) => sum + m.size, 0),
    });

    let acceptedIds: number[];
    try {
      acceptedIds = await accepted;
    } catch (error) {
      for (const state of states) {
        this.setSendStatus(state, 'declined', (error as Error).message);
      }
      return batchId;
    }

    for (const state of states) {
      if (!acceptedIds.includes(state.item.fileId)) {
        this.setSendStatus(state, 'declined');
        continue;
      }
      await this.pumpFile(state, batch);
    }

    return batchId;
  }

  /** Streams one file, honouring pause, cancel and backpressure. */
  private async pumpFile(state: SendState, batch: BatchState): Promise<void> {
    if (state.cancelled || this.closed) return;

    // A resumed file restarts from the last chunk the receiver confirmed, not
    // from the last one we handed to the socket — anything in flight when the
    // link dropped never landed.
    const startSeq = state.ackedSeq + 1;

    this.sendControl({
      type: 'file-start',
      batchId: batch.batchId,
      fileId: state.item.fileId,
      chunkSize: state.chunker.chunkSize,
      totalChunks: state.chunker.totalChunks,
      startSeq,
    });

    state.item.startedAt ??= Date.now();
    this.setSendStatus(state, 'transferring');

    try {
      for await (const { seq, payload } of state.chunker.chunks(startSeq)) {
        if (state.cancelled || this.closed) return;

        if (batch.paused) {
          this.setSendStatus(state, 'paused');
          await this.waitWhilePaused(batch.batchId);
          if (state.cancelled || this.closed) return;
          this.setSendStatus(state, 'transferring');
        }

        await this.waitForDrain();
        // Network buffer has room; now make sure the *receiver* has kept up.
        await this.waitForAckWindow(state, seq);
        if (state.cancelled || this.closed) return;

        this.transport.sendData(encodeChunk(state.item.fileId, seq, payload));

        state.item.bytesTransferred = Math.min(
          state.item.size,
          state.chunker.byteOffset(seq) + payload.byteLength,
        );
        this.emit('progress', state.item.fileId, 'send', state.item.bytesTransferred);
      }

      this.sendControl({ type: 'file-complete', fileId: state.item.fileId });
    } catch (error) {
      this.setSendStatus(state, 'failed', error instanceof Error ? error.message : 'Send failed');
      this.emit('failure', state.item.fileId, state.item.errorMessage ?? 'Send failed');
    }
  }

  /**
   * Blocks while the transport's send buffer is above the high watermark.
   *
   * Without this the loop reads from disk as fast as the disk allows and queues
   * gigabytes into a channel that drains at network speed — the tab runs out of
   * memory long before the transfer finishes.
   */
  private waitForDrain(): Promise<void> {
    if (this.transport.bufferedAmount < BUFFER_HIGH_WATERMARK) return Promise.resolve();

    return new Promise<void>((resolve) => {
      let settled = false;
      const release = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };

      // `bufferedamountlow` only fires on a downward crossing. If the buffer
      // was already draining when we checked, that edge can be missed — the
      // timeout guarantees the loop always wakes up again.
      const timer = setTimeout(release, 250);
      this.drainWaiters.push(release);
    });
  }

  private releaseDrain(): void {
    const waiters = this.drainWaiters;
    this.drainWaiters = [];
    for (const resolve of waiters) resolve();
  }

  /**
   * Holds the sender within `MAX_UNACKED_CHUNKS` of the last confirmed write.
   *
   * Transport backpressure alone is not enough: it only reports the network
   * buffer. A phone writing to OPFS off a fast link acknowledges far more
   * slowly than the channel drains, and without this the receiver's write
   * queue would grow without bound for the whole transfer.
   */
  private async waitForAckWindow(state: SendState, seq: number): Promise<void> {
    while (
      !state.cancelled &&
      !this.closed &&
      seq - state.ackedSeq > MAX_UNACKED_CHUNKS
    ) {
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
    }
  }

  private waitWhilePaused(batchId: string): Promise<void> {
    return new Promise<void>((resolve) => {
      const waiters = this.pauseWaiters.get(batchId) ?? [];
      waiters.push(resolve);
      this.pauseWaiters.set(batchId, waiters);
    });
  }

  /* ---------------------------------------------------------------------- */
  /* Queue control                                                          */
  /* ---------------------------------------------------------------------- */

  pause(batchId: string): void {
    const batch = this.batches.get(batchId);
    if (!batch || batch.paused) return;
    batch.paused = true;
    this.sendControl({ type: 'pause', batchId });
  }

  resume(batchId: string): void {
    const batch = this.batches.get(batchId);
    if (!batch?.paused) return;
    batch.paused = false;

    const waiters = this.pauseWaiters.get(batchId) ?? [];
    this.pauseWaiters.delete(batchId);
    for (const resolve of waiters) resolve();

    const first = batch.fileIds[0];
    this.sendControl({
      type: 'resume',
      batchId,
      fileId: first ?? 0,
      fromSeq: first !== undefined ? (this.sends.get(first)?.ackedSeq ?? -1) + 1 : 0,
    });
  }

  cancel(batchId: string, fileId?: number): void {
    const batch = this.batches.get(batchId);
    if (!batch) return;

    const targets = fileId !== undefined ? [fileId] : batch.fileIds;
    for (const id of targets) {
      const send = this.sends.get(id);
      if (send && !isFinished(send.item.status)) {
        send.cancelled = true;
        this.setSendStatus(send, 'cancelled');
      }

      const receive = this.receives.get(id);
      if (receive) {
        void receive.sink?.abort();
        this.setReceiveStatus(receive, 'cancelled');
        this.receives.delete(id);
      }
    }

    // Release the pause gate so a cancelled-while-paused loop can exit.
    const waiters = this.pauseWaiters.get(batchId) ?? [];
    this.pauseWaiters.delete(batchId);
    for (const resolve of waiters) resolve();

    this.sendControl({ type: 'cancel', batchId, ...(fileId !== undefined ? { fileId } : {}) });
  }

  /* ---------------------------------------------------------------------- */
  /* Incoming decisions                                                     */
  /* ---------------------------------------------------------------------- */

  /**
   * Accepts an offered batch.
   *
   * `saveHandles` comes from the Accept click, because showSaveFilePicker only
   * works inside a user gesture and the engine has no gesture of its own.
   */
  acceptBatch(batchId: string, saveHandles?: Map<number, FileSystemFileHandle>): void {
    const files = this.pendingOffers.get(batchId);
    if (!files) return;
    this.pendingOffers.delete(batchId);

    for (const meta of files) {
      const item: TransferItem = {
        id: uid('rx'),
        fileId: meta.fileId,
        batchId,
        direction: 'receive',
        name: meta.name,
        size: meta.size,
        mime: meta.mime,
        relativePath: meta.relativePath,
        status: 'queued',
        bytesTransferred: 0,
        startedAt: null,
        completedAt: null,
      };

      this.receives.set(meta.fileId, {
        item,
        // The sink is created on `file-start`, not here: only then do we know
        // the sender actually intends to send this file.
        sink: null,
        sinkReady: null,
        writeChain: Promise.resolve(),
        expectedSeq: 0,
        totalChunks: 0,
        lastAckAt: 0,
        chunksSinceAck: 0,
        bytesWritten: 0,
        failed: false,
        senderFinished: false,
        finalising: false,
        stallTimer: null,
      });

      this.emit('item', item);
    }

    this.pendingSaveHandles = saveHandles ?? null;
    this.batches.set(batchId, {
      batchId,
      fileIds: files.map((f) => f.fileId),
      paused: false,
    });

    this.sendControl({
      type: 'batch-accept',
      batchId,
      acceptedFileIds: files.map((f) => f.fileId),
    });
  }

  declineBatch(batchId: string, reason?: string): void {
    this.pendingOffers.delete(batchId);
    this.sendControl({ type: 'batch-decline', batchId, ...(reason ? { reason } : {}) });
  }

  /* ---------------------------------------------------------------------- */
  /* Control routing                                                        */
  /* ---------------------------------------------------------------------- */

  private onControl(raw: string): void {
    const message = decodeControl(raw);
    if (!message) return;

    switch (message.type) {
      case 'hello':
        this.chunkSize = negotiateChunkSize(preferredChunkSize(), message.maxChunkSize);
        this.emit('handshake', this.chunkSize);
        break;

      case 'batch-offer': {
        this.pendingOffers.set(message.batchId, message.files);
        this.emit('offer', {
          batchId: message.batchId,
          direction: 'receive',
          files: message.files,
          totalBytes: message.totalBytes,
          fromDeviceName: this.peerName,
          receivedAt: Date.now(),
        });
        break;
      }

      case 'batch-accept': {
        this.batches.get(message.batchId)?.decision?.resolve(message.acceptedFileIds);
        break;
      }

      case 'batch-decline': {
        this.batches
          .get(message.batchId)
          ?.decision?.reject(new Error(message.reason ?? 'The other device declined the transfer.'));
        break;
      }

      case 'file-start':
        void this.beginReceive(message.fileId, message.totalChunks, message.startSeq);
        break;

      case 'file-ack': {
        const send = this.sends.get(message.fileId);
        if (send) send.ackedSeq = Math.max(send.ackedSeq, message.seq);
        break;
      }

      case 'file-complete':
        this.finishReceive(message.fileId);
        break;

      case 'file-done': {
        const send = this.sends.get(message.fileId);
        if (!send) break;
        send.item.bytesTransferred = send.item.size;
        this.setSendStatus(send, 'completed');
        this.emit('complete', send.item);
        break;
      }

      case 'pause': {
        const batch = this.batches.get(message.batchId);
        if (batch) batch.paused = true;
        for (const id of batch?.fileIds ?? []) {
          const receive = this.receives.get(id);
          if (receive && receive.item.status === 'transferring') {
            this.setReceiveStatus(receive, 'paused');
          }
        }
        break;
      }

      case 'resume': {
        const batch = this.batches.get(message.batchId);
        if (batch) batch.paused = false;
        break;
      }

      case 'cancel': {
        const ids = message.fileId !== undefined
          ? [message.fileId]
          : (this.batches.get(message.batchId)?.fileIds ?? []);

        for (const id of ids) {
          const receive = this.receives.get(id);
          if (receive) {
            void receive.sink?.abort();
            this.setReceiveStatus(receive, 'cancelled');
            this.receives.delete(id);
          }
          const send = this.sends.get(id);
          if (send && !isFinished(send.item.status)) {
            send.cancelled = true;
            this.setSendStatus(send, 'cancelled');
          }
        }
        break;
      }

      case 'error':
        this.emit('failure', message.fileId ?? null, message.detail ?? message.code);
        break;

      case 'ping':
        this.sendControl({ type: 'pong', t: message.t });
        break;

      case 'pong':
      case 'chunk-nack':
        break;

      default:
        break;
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Incoming data                                                          */
  /* ---------------------------------------------------------------------- */

  private beginReceive(fileId: number, totalChunks: number, startSeq: number): void {
    const state = this.receives.get(fileId);
    if (!state) return;

    state.totalChunks = totalChunks;
    state.expectedSeq = startSeq;

    // Assigned synchronously so that a chunk arriving on the very next event
    // loop turn has something to await instead of finding `sink` still null.
    state.sinkReady ??= createSink({
      fileName: state.item.name,
      mime: state.item.mime,
      saveHandle: this.pendingSaveHandles?.get(fileId) ?? null,
    })
      .then((sink) => {
        state.sink = sink;
        return sink;
      })
      .catch((error: unknown) => {
        state.failed = true;
        this.setReceiveStatus(
          state,
          'failed',
          error instanceof Error ? error.message : 'Could not open a place to save this file.',
        );
        this.sendControl({ type: 'error', code: 'SINK_UNAVAILABLE', fileId });
        return null;
      });

    state.item.startedAt ??= Date.now();
    this.setReceiveStatus(state, 'transferring');
  }

  private onData(buffer: ArrayBuffer): void {
    const frame = decodeChunk(buffer);
    if (!frame) return;

    const state = this.receives.get(frame.fileId);
    if (!state || state.failed) return;

    // `payload` is a view over the transport's buffer, and the write below is
    // deferred onto the chain — so the bytes must be copied now, before that
    // buffer can be recycled.
    const payload = new Uint8Array(frame.payload);
    const seq = frame.seq;
    const fileId = frame.fileId;

    // Appending to the chain preserves arrival order no matter how the awaits
    // inside interleave, and lets writes start before the sink even exists.
    state.writeChain = state.writeChain.then(() => this.writeChunk(state, fileId, seq, payload));
  }

  private async writeChunk(
    state: ReceiveState,
    fileId: number,
    seq: number,
    payload: Uint8Array,
  ): Promise<void> {
    if (state.failed) return;

    const sink = state.sink ?? (await state.sinkReady);
    if (!sink) return;

    // The channel is ordered and reliable, so a gap means genuine loss rather
    // than reordering — ask for the missing range instead of writing corrupt
    // data at the wrong offset.
    if (seq !== state.expectedSeq) {
      if (seq < state.expectedSeq) return; // duplicate after a resume
      this.sendControl({
        type: 'chunk-nack',
        fileId,
        seqs: rangeBetween(state.expectedSeq, seq),
      });
      return;
    }

    try {
      await sink.write(payload);
    } catch (error) {
      state.failed = true;
      this.setReceiveStatus(
        state,
        'failed',
        error instanceof Error ? error.message : 'Could not write the file.',
      );
      this.sendControl({ type: 'error', code: 'SINK_UNAVAILABLE', fileId });
      return;
    }

    state.expectedSeq += 1;
    state.bytesWritten += payload.byteLength;
    state.item.bytesTransferred = state.bytesWritten;
    state.chunksSinceAck += 1;
    this.emit('progress', fileId, 'receive', state.bytesWritten);

    // ACK in batches. One ACK per chunk would put a control message on the wire
    // for every 64 KiB, which measurably slows the transfer down — but the ACK
    // also releases the sender's flow-control window, so it cannot be too lazy.
    const now = Date.now();
    if (state.chunksSinceAck >= ACK_INTERVAL_CHUNKS || now - state.lastAckAt >= ACK_INTERVAL_MS) {
      this.flushAck(state, fileId, now);
    }

    // We are already inside the write chain here, so every earlier chunk has
    // landed — the counter alone is enough to know the file is whole.
    if (state.senderFinished && state.expectedSeq >= state.totalChunks) {
      await this.finalise(state, fileId);
    }
  }

  private flushAck(state: ReceiveState, fileId: number, now = Date.now()): void {
    state.chunksSinceAck = 0;
    state.lastAckAt = now;
    this.sendControl({
      type: 'file-ack',
      fileId,
      seq: state.expectedSeq - 1,
      bytesWritten: state.bytesWritten,
    });
  }

  /**
   * Handles `file-complete`.
   *
   * This only records that the sender is done pushing. The decision to close
   * the sink is queued behind the write chain and still gated on the chunk
   * count, because the last chunks are very likely still in flight on the
   * other stream.
   */
  private finishReceive(fileId: number): void {
    const state = this.receives.get(fileId);
    if (!state) return;

    state.senderFinished = true;

    state.writeChain = state.writeChain.then(async () => {
      if (state.expectedSeq >= state.totalChunks) {
        await this.finalise(state, fileId);
        return;
      }

      // Data is still arriving. Arm a deadline so a genuinely stalled transfer
      // reports a failure instead of hanging on a spinner forever.
      if (state.stallTimer) clearTimeout(state.stallTimer);
      state.stallTimer = setTimeout(() => {
        if (state.finalising || state.failed) return;
        const message = `Transfer stalled with ${state.expectedSeq} of ${state.totalChunks} chunks received.`;
        state.failed = true;
        this.setReceiveStatus(state, 'failed', message);
        this.emit('failure', fileId, message);
        void state.sink?.abort();
        this.receives.delete(fileId);
      }, STALL_TIMEOUT_MS);
    });
  }

  /** Closes the sink and verifies the file actually arrived intact. */
  private async finalise(state: ReceiveState, fileId: number): Promise<void> {
    if (state.finalising || state.failed) return;
    state.finalising = true;

    if (state.stallTimer) {
      clearTimeout(state.stallTimer);
      state.stallTimer = null;
    }

    const sink = state.sink ?? (await state.sinkReady);
    if (!sink) return;

    try {
      const result = await sink.close();

      // A sink that silently wrote the wrong number of bytes must never be
      // reported as a completed transfer. Handing back a truncated file
      // labelled "Done" is worse than an outright failure, because the user
      // deletes the original believing it arrived.
      if (state.bytesWritten !== state.item.size) {
        throw new Error(
          `Expected ${state.item.size} bytes but wrote ${state.bytesWritten}. The file is incomplete.`,
        );
      }

      state.item.result = { ...result, sinkKind: sink.kind };
      state.item.bytesTransferred = state.bytesWritten;
      this.setReceiveStatus(state, 'completed');
      this.emit('complete', state.item);

      this.sendControl({ type: 'file-done', fileId, bytesWritten: state.bytesWritten });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Could not finish writing the file.';
      state.failed = true;
      this.setReceiveStatus(state, 'failed', message);
      this.emit('failure', fileId, message);
      this.sendControl({ type: 'error', code: 'TRANSFER_INTERRUPTED', fileId, detail: message });
    } finally {
      this.receives.delete(fileId);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Helpers                                                                */
  /* ---------------------------------------------------------------------- */

  private sendControl(message: ControlMessage): void {
    if (this.closed) return;
    try {
      this.transport.sendControl(encodeControl(message));
    } catch {
      /* The transport reports its own failures through the state event. */
    }
  }

  private setSendStatus(state: SendState, status: TransferStatus, message?: string): void {
    state.item.status = status;
    if (message) state.item.errorMessage = message;
    if (isFinished(status)) state.item.completedAt = Date.now();
    this.emit('item', { ...state.item });
  }

  private setReceiveStatus(state: ReceiveState, status: TransferStatus, message?: string): void {
    state.item.status = status;
    if (message) state.item.errorMessage = message;
    if (isFinished(status)) state.item.completedAt = Date.now();
    this.emit('item', { ...state.item });
  }

  private failAllActive(message: string): void {
    for (const state of this.sends.values()) {
      if (!isFinished(state.item.status)) this.setSendStatus(state, 'failed', message);
    }
    for (const state of this.receives.values()) {
      if (!isFinished(state.item.status)) this.setReceiveStatus(state, 'failed', message);
    }
    // Unblock anything parked on a gate so the loops can unwind.
    this.releaseDrain();
    for (const [, waiters] of this.pauseWaiters) for (const resolve of waiters) resolve();
    this.pauseWaiters.clear();
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;

    for (const state of this.receives.values()) void state.sink?.abort();
    this.receives.clear();
    this.sends.clear();
    this.batches.clear();
    this.pendingOffers.clear();

    this.releaseDrain();
    for (const off of this.unsubscribers) off();
    this.removeAllListeners();
  }
}

function isFinished(status: TransferStatus): boolean {
  return (
    status === 'completed' || status === 'failed' || status === 'cancelled' || status === 'declined'
  );
}

/** Inclusive of `from`, exclusive of `to`, capped so one gap cannot flood the channel. */
function rangeBetween(from: number, to: number): number[] {
  const seqs: number[] = [];
  for (let seq = from; seq < to && seqs.length < 256; seq += 1) seqs.push(seq);
  return seqs;
}

/**
 * Largest chunk this browser is comfortable putting on a data channel.
 *
 * Older Safari refuses SCTP messages above 16 KiB outright, so it advertises
 * the floor and the two peers meet at the smaller of the two.
 */
function preferredChunkSize(): number {
  if (typeof navigator === 'undefined') return DEFAULT_CHUNK_SIZE;

  const ua = navigator.userAgent;
  const isSafari = /Safari\//.test(ua) && !/Chrome|Chromium|Edg|OPR/.test(ua);
  if (!isSafari) return DEFAULT_CHUNK_SIZE;

  const version = Number(/Version\/(\d+)/.exec(ua)?.[1] ?? '0');
  return version >= 15 ? DEFAULT_CHUNK_SIZE : MIN_CHUNK_SIZE;
}
