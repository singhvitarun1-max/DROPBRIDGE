/**
 * Reads a File in fixed-size chunks without ever holding the whole thing.
 *
 * `File.slice()` returns a lazy Blob view — no bytes are read until
 * `arrayBuffer()` is awaited — which is what allows a 10 GB file to be sent
 * from a tab with a few hundred MB of headroom.
 */
export class FileChunker {
  private readonly file: File;
  readonly chunkSize: number;
  readonly totalChunks: number;

  constructor(file: File, chunkSize: number) {
    if (chunkSize <= 0) throw new Error('chunkSize must be positive');
    this.file = file;
    this.chunkSize = chunkSize;
    // A zero-byte file still gets one (empty) chunk so it has the same
    // start → chunks → complete lifecycle as any other file.
    this.totalChunks = file.size === 0 ? 1 : Math.ceil(file.size / chunkSize);
  }

  get size(): number {
    return this.file.size;
  }

  byteOffset(seq: number): number {
    return seq * this.chunkSize;
  }

  /** Byte length of a specific chunk, accounting for a short final one. */
  chunkLength(seq: number): number {
    if (this.file.size === 0) return 0;
    const start = this.byteOffset(seq);
    return Math.max(0, Math.min(this.chunkSize, this.file.size - start));
  }

  async read(seq: number): Promise<Uint8Array> {
    if (seq < 0 || seq >= this.totalChunks) {
      throw new RangeError(`Chunk ${seq} is outside 0..${this.totalChunks - 1}`);
    }

    const start = this.byteOffset(seq);
    const end = Math.min(start + this.chunkSize, this.file.size);
    const buffer = await this.file.slice(start, end).arrayBuffer();
    return new Uint8Array(buffer);
  }

  /**
   * Sequential iterator from `startSeq`.
   *
   * Resuming is just a different starting index — there is no separate resume
   * path to get wrong.
   */
  async *chunks(startSeq = 0): AsyncGenerator<{ seq: number; payload: Uint8Array }> {
    for (let seq = startSeq; seq < this.totalChunks; seq += 1) {
      yield { seq, payload: await this.read(seq) };
    }
  }
}

/**
 * Files dropped as a folder carry a `webkitRelativePath`; ordinary picks do not.
 * Preserving it lets the receiver rebuild the directory structure.
 */
export function relativePathOf(file: File): string | undefined {
  const path = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
  return path && path !== file.name ? path : undefined;
}
