import { describe, expect, it } from 'vitest';
import { FileChunker, relativePathOf } from './chunker';

function fileOf(bytes: number, name = 'test.bin'): File {
  const data = new Uint8Array(bytes);
  for (let i = 0; i < bytes; i += 1) data[i] = i % 256;
  return new File([data], name, { type: 'application/octet-stream' });
}

describe('FileChunker', () => {
  it('splits a file into the expected number of chunks', () => {
    expect(new FileChunker(fileOf(1000), 100).totalChunks).toBe(10);
    expect(new FileChunker(fileOf(1001), 100).totalChunks).toBe(11);
    expect(new FileChunker(fileOf(99), 100).totalChunks).toBe(1);
  });

  it('gives a zero-byte file one chunk so it still has a lifecycle', () => {
    const chunker = new FileChunker(fileOf(0), 100);
    expect(chunker.totalChunks).toBe(1);
    expect(chunker.chunkLength(0)).toBe(0);
  });

  it('reports a short final chunk correctly', () => {
    const chunker = new FileChunker(fileOf(250), 100);
    expect(chunker.chunkLength(0)).toBe(100);
    expect(chunker.chunkLength(2)).toBe(50);
  });

  it('reads chunk contents at the right offsets', async () => {
    const chunker = new FileChunker(fileOf(300), 100);

    const first = await chunker.read(0);
    const last = await chunker.read(2);

    expect(first.byteLength).toBe(100);
    expect(first[0]).toBe(0);
    expect(last[0]).toBe(200 % 256);
  });

  it('rejects an out-of-range chunk index', async () => {
    const chunker = new FileChunker(fileOf(100), 100);
    await expect(chunker.read(1)).rejects.toThrow(RangeError);
    await expect(chunker.read(-1)).rejects.toThrow(RangeError);
  });

  it('rejects a non-positive chunk size', () => {
    expect(() => new FileChunker(fileOf(10), 0)).toThrow(/positive/);
  });

  it('reassembles to exactly the original bytes', async () => {
    const original = fileOf(1234);
    const chunker = new FileChunker(original, 100);

    const parts: Uint8Array[] = [];
    for await (const { payload } of chunker.chunks()) parts.push(payload);

    const rebuilt = new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer());
    const expected = new Uint8Array(await original.arrayBuffer());

    expect(rebuilt.byteLength).toBe(expected.byteLength);
    expect(Array.from(rebuilt)).toEqual(Array.from(expected));
  });

  it('resumes from an arbitrary sequence, which is all resume is', async () => {
    const chunker = new FileChunker(fileOf(1000), 100);

    const seqs: number[] = [];
    for await (const { seq } of chunker.chunks(7)) seqs.push(seq);

    expect(seqs).toEqual([7, 8, 9]);
  });
});

describe('relativePathOf', () => {
  it('returns undefined for a plain file pick', () => {
    expect(relativePathOf(fileOf(1, 'photo.jpg'))).toBeUndefined();
  });

  it('returns the folder path when the file came from a directory pick', () => {
    const file = fileOf(1, 'photo.jpg');
    Object.defineProperty(file, 'webkitRelativePath', { value: 'holiday/2024/photo.jpg' });
    expect(relativePathOf(file)).toBe('holiday/2024/photo.jpg');
  });
});
