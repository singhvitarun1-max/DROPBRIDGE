import { describe, expect, it } from 'vitest';
import {
  FRAME_HEADER_BYTES,
  MAX_CHUNK_SIZE,
  MIN_CHUNK_SIZE,
  negotiateChunkSize,
} from './constants.js';
import {
  chunkCount,
  decodeChunk,
  decodeControl,
  encodeChunk,
  encodeControl,
  type ControlMessage,
} from './frames.js';

describe('binary chunk framing', () => {
  it('round-trips a payload with its file id and sequence', () => {
    const payload = new Uint8Array([1, 2, 3, 250, 251, 255, 0]);
    const frame = decodeChunk(encodeChunk(42, 1337, payload));

    expect(frame).not.toBeNull();
    expect(frame?.fileId).toBe(42);
    expect(frame?.seq).toBe(1337);
    expect(Array.from(frame!.payload)).toEqual(Array.from(payload));
  });

  it('handles the uint32 boundaries without wrapping', () => {
    const maxU32 = 0xffffffff;
    const frame = decodeChunk(encodeChunk(maxU32, maxU32, new Uint8Array([9])));

    expect(frame?.fileId).toBe(maxU32);
    expect(frame?.seq).toBe(maxU32);
  });

  it('round-trips a zero-length payload', () => {
    const frame = decodeChunk(encodeChunk(1, 0, new Uint8Array(0)));

    expect(frame).not.toBeNull();
    expect(frame?.payload.byteLength).toBe(0);
  });

  it('emits exactly the header plus the payload', () => {
    const payload = new Uint8Array(1024);
    expect(encodeChunk(1, 1, payload).byteLength).toBe(FRAME_HEADER_BYTES + 1024);
  });

  it('decodes from a Uint8Array view with a non-zero byte offset', () => {
    // Mirrors what happens when a chunk arrives inside a pooled Node Buffer.
    const encoded = new Uint8Array(encodeChunk(7, 8, new Uint8Array([4, 5, 6])));
    const padded = new Uint8Array(encoded.byteLength + 16);
    padded.set(encoded, 16);
    const view = padded.subarray(16);

    const frame = decodeChunk(view);
    expect(frame?.fileId).toBe(7);
    expect(frame?.seq).toBe(8);
    expect(Array.from(frame!.payload)).toEqual([4, 5, 6]);
  });

  it('rejects a buffer shorter than the header', () => {
    expect(decodeChunk(new Uint8Array(FRAME_HEADER_BYTES - 1))).toBeNull();
  });

  it('rejects an unknown frame kind', () => {
    const bytes = new Uint8Array(FRAME_HEADER_BYTES + 1);
    bytes[0] = 0xfe;
    expect(decodeChunk(bytes)).toBeNull();
  });
});

describe('control framing', () => {
  it('round-trips every control message shape', () => {
    const messages: ControlMessage[] = [
      { type: 'hello', protocolVersion: 1, maxChunkSize: 65536, device: { name: 'A', platform: 'Windows' }, capabilities: [] },
      { type: 'batch-offer', batchId: 'b1', files: [], totalBytes: 0 },
      { type: 'batch-accept', batchId: 'b1', acceptedFileIds: [1, 2] },
      { type: 'batch-decline', batchId: 'b1' },
      { type: 'file-start', batchId: 'b1', fileId: 1, chunkSize: 65536, totalChunks: 10, startSeq: 0 },
      { type: 'file-ack', fileId: 1, seq: 5, bytesWritten: 100 },
      { type: 'chunk-nack', fileId: 1, seqs: [3, 4] },
      { type: 'file-complete', fileId: 1 },
      { type: 'file-done', fileId: 1, bytesWritten: 100 },
      { type: 'pause', batchId: 'b1' },
      { type: 'resume', batchId: 'b1', fileId: 1, fromSeq: 5 },
      { type: 'cancel', batchId: 'b1' },
      { type: 'error', code: 'INTERNAL' },
      { type: 'ping', t: 1 },
      { type: 'pong', t: 1 },
    ];

    for (const message of messages) {
      expect(decodeControl(encodeControl(message))).toEqual(message);
    }
  });

  it('returns null for malformed JSON instead of throwing', () => {
    expect(decodeControl('{not json')).toBeNull();
  });

  it('returns null when the discriminant is missing', () => {
    expect(decodeControl('{"foo":1}')).toBeNull();
    expect(decodeControl('null')).toBeNull();
    expect(decodeControl('[]')).toBeNull();
  });
});

describe('chunkCount', () => {
  it('rounds up partial chunks', () => {
    expect(chunkCount(100, 64)).toBe(2);
    expect(chunkCount(128, 64)).toBe(2);
    expect(chunkCount(129, 64)).toBe(3);
  });

  it('gives a zero-byte file a single chunk so it still has a lifecycle', () => {
    expect(chunkCount(0, 64)).toBe(1);
  });

  it('stays exact for a 10 GB file', () => {
    const tenGb = 10 * 1024 ** 3;
    expect(chunkCount(tenGb, 65536)).toBe(163_840);
  });
});

describe('negotiateChunkSize', () => {
  it('takes the smaller of the two offers', () => {
    expect(negotiateChunkSize(65536, 16384)).toBe(16384);
    expect(negotiateChunkSize(16384, 65536)).toBe(16384);
  });

  it('clamps into the supported range', () => {
    expect(negotiateChunkSize(1024, 1024)).toBe(MIN_CHUNK_SIZE);
    expect(negotiateChunkSize(1024 ** 2, 1024 ** 2)).toBe(MAX_CHUNK_SIZE);
  });

  it('falls back to the floor for a nonsense offer', () => {
    expect(negotiateChunkSize(Number.NaN, 65536)).toBe(MIN_CHUNK_SIZE);
  });
});
