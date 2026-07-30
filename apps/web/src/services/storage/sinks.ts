import type { FileSink, SinkKind, SinkResult } from '@/types/transfer';

/* -------------------------------------------------------------------------- */
/* Capability detection                                                       */
/* -------------------------------------------------------------------------- */

interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: Array<{ description?: string; accept: Record<string, string[]> }>;
}

type WindowWithPicker = Window & {
  showSaveFilePicker?: (options?: SaveFilePickerOptions) => Promise<FileSystemFileHandle>;
};

export function supportsFileSystemAccess(): boolean {
  if (typeof window === 'undefined') return false;
  // Cross-origin iframes expose the function but always reject; requiring a
  // top-level context avoids offering a save path that cannot work.
  return typeof (window as WindowWithPicker).showSaveFilePicker === 'function' && window.self === window.top;
}

export function supportsOpfs(): boolean {
  if (typeof navigator === 'undefined') return false;
  return typeof navigator.storage?.getDirectory === 'function';
}

/**
 * Best sink this browser can offer, ignoring whether a user gesture is
 * available. Used to warn about size limits before a transfer starts.
 */
export function bestAvailableSink(): SinkKind {
  if (supportsFileSystemAccess()) return 'fsa';
  if (supportsOpfs()) return 'opfs';
  return 'memory';
}

/** Rough ceiling for the chosen sink, used for pre-flight warnings. */
export function sinkSizeLimit(kind: SinkKind): number | null {
  switch (kind) {
    case 'fsa':
      // Streams straight to the filesystem — bounded only by the disk.
      return null;
    case 'opfs':
      // Quota-bound; ask the browser rather than guessing.
      return null;
    case 'memory':
      // Blob parts live in RAM until assembled. ~2 GB is where tabs start dying.
      return 2 * 1024 * 1024 * 1024;
    default:
      return null;
  }
}

export async function availableQuotaBytes(): Promise<number | null> {
  try {
    const estimate = await navigator.storage?.estimate?.();
    if (!estimate?.quota) return null;
    return estimate.quota - (estimate.usage ?? 0);
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* 1. File System Access — streams to the user's chosen location              */
/* -------------------------------------------------------------------------- */

/**
 * Opens the save dialog.
 *
 * MUST be called synchronously from a user gesture — which is why the Accept
 * button triggers it rather than the transfer engine. Returns null when the
 * user cancels the picker.
 */
export async function requestSaveHandle(suggestedName: string): Promise<FileSystemFileHandle | null> {
  const picker = (window as WindowWithPicker).showSaveFilePicker;
  if (!picker) return null;

  try {
    return await picker({ suggestedName });
  } catch (error) {
    // AbortError means the user closed the dialog; anything else means the
    // API is unusable here. Both fall back to another sink.
    if (error instanceof DOMException && error.name === 'AbortError') return null;
    return null;
  }
}

export class FileSystemAccessSink implements FileSink {
  readonly kind: SinkKind = 'fsa';
  private writable: FileSystemWritableFileStream | null = null;
  private readonly handle: FileSystemFileHandle;

  private constructor(handle: FileSystemFileHandle, writable: FileSystemWritableFileStream) {
    this.handle = handle;
    this.writable = writable;
  }

  static async create(handle: FileSystemFileHandle): Promise<FileSystemAccessSink> {
    const writable = await handle.createWritable();
    return new FileSystemAccessSink(handle, writable);
  }

  async write(chunk: Uint8Array): Promise<void> {
    if (!this.writable) throw new Error('Sink is closed');
    // The stream applies its own backpressure through this promise, which is
    // what keeps a 10 GB transfer from outrunning the disk.
    await this.writable.write(chunk as unknown as BufferSource);
  }

  async close(): Promise<SinkResult> {
    if (!this.writable) return { saved: true };
    await this.writable.close();
    this.writable = null;
    // Already at its final location — nothing left for the user to do.
    return { saved: true };
  }

  async abort(): Promise<void> {
    // Aborting the stream discards the buffered writes. The file the picker
    // created stays on disk, partially written — we have no permission to
    // delete a file the user chose, so the UI reports the transfer as
    // cancelled and leaves the decision to them.
    try {
      await this.writable?.abort();
    } catch {
      /* already gone */
    }
    this.writable = null;
  }

  get fileName(): string {
    return this.handle.name;
  }
}

/* -------------------------------------------------------------------------- */
/* 2. OPFS — origin-private storage, then hand the user a download            */
/* -------------------------------------------------------------------------- */

/**
 * Writes into the origin-private file system.
 *
 * This is the path that makes large transfers work on Android Chrome and
 * Safari, neither of which offers showSaveFilePicker. Bytes never sit in JS
 * memory; only at the end do we hand back a File (which the browser keeps
 * backed by disk, so creating a download URL does not materialise 10 GB).
 *
 * A dedicated worker using createSyncAccessHandle would squeeze out more
 * throughput, at the cost of a worker round-trip per chunk. createWritable is
 * async, off the main thread internally, and supported everywhere OPFS is —
 * so it is the better default.
 */
export class OpfsSink implements FileSink {
  readonly kind: SinkKind = 'opfs';
  private writable: FileSystemWritableFileStream | null = null;
  private readonly fileName: string;
  private readonly directory: FileSystemDirectoryHandle;

  private constructor(
    directory: FileSystemDirectoryHandle,
    fileName: string,
    writable: FileSystemWritableFileStream,
  ) {
    this.directory = directory;
    this.fileName = fileName;
    this.writable = writable;
  }

  static async create(fileName: string): Promise<OpfsSink> {
    const root = await navigator.storage.getDirectory();
    const directory = await root.getDirectoryHandle('dropbridge', { create: true });

    // Namespaced so two transfers of "photo.jpg" in one session cannot collide.
    const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${sanitise(fileName)}`;
    const handle = await directory.getFileHandle(unique, { create: true });

    if (typeof handle.createWritable !== 'function') {
      throw new Error('OPFS writable streams are unavailable');
    }

    const writable = await handle.createWritable();
    return new OpfsSink(directory, unique, writable);
  }

  async write(chunk: Uint8Array): Promise<void> {
    if (!this.writable) throw new Error('Sink is closed');
    await this.writable.write(chunk as unknown as BufferSource);
  }

  async close(): Promise<SinkResult> {
    if (!this.writable) throw new Error('Sink is closed');
    await this.writable.close();
    this.writable = null;

    const handle = await this.directory.getFileHandle(this.fileName);
    const file = await handle.getFile();

    // The object URL points at a disk-backed File, so this stays O(1) in memory
    // no matter how large the transfer was.
    return { saved: false, url: URL.createObjectURL(file), blob: file };
  }

  async abort(): Promise<void> {
    try {
      await this.writable?.abort();
    } catch {
      /* already gone */
    }
    this.writable = null;
    await this.directory.removeEntry(this.fileName).catch(() => {});
  }
}

/** Clears anything left in OPFS by an interrupted session. */
export async function purgeOpfsScratch(): Promise<void> {
  if (!supportsOpfs()) return;
  try {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry('dropbridge', { recursive: true });
  } catch {
    /* nothing to clean */
  }
}

/* -------------------------------------------------------------------------- */
/* 3. Memory — universal fallback                                             */
/* -------------------------------------------------------------------------- */

export class MemorySink implements FileSink {
  readonly kind: SinkKind = 'memory';
  private parts: Uint8Array[] = [];
  private readonly mime: string;
  private closed = false;

  constructor(mime: string) {
    this.mime = mime || 'application/octet-stream';
  }

  write(chunk: Uint8Array): Promise<void> {
    if (this.closed) return Promise.reject(new Error('Sink is closed'));
    // The chunk is a view over the transport's receive buffer, which will be
    // reused. Copying is mandatory, not defensive.
    this.parts.push(new Uint8Array(chunk));
    return Promise.resolve();
  }

  close(): Promise<SinkResult> {
    this.closed = true;
    const blob = new Blob(this.parts as unknown as BlobPart[], { type: this.mime });
    // Release the individual parts now that the Blob owns the bytes.
    this.parts = [];
    return Promise.resolve({ saved: false, url: URL.createObjectURL(blob), blob });
  }

  abort(): Promise<void> {
    this.closed = true;
    this.parts = [];
    return Promise.resolve();
  }
}

/* -------------------------------------------------------------------------- */
/* Factory                                                                    */
/* -------------------------------------------------------------------------- */

export interface CreateSinkOptions {
  fileName: string;
  mime: string;
  /** Acquired from the Accept click, when the browser supports the picker. */
  saveHandle?: FileSystemFileHandle | null;
}

/**
 * Picks the best sink that will actually work for this file, degrading rather
 * than failing: a browser without the picker still gets OPFS, and a browser
 * without either still receives the file into memory.
 */
export async function createSink({
  fileName,
  mime,
  saveHandle,
}: CreateSinkOptions): Promise<FileSink> {
  if (saveHandle) {
    try {
      return await FileSystemAccessSink.create(saveHandle);
    } catch {
      /* fall through */
    }
  }

  if (supportsOpfs()) {
    try {
      return await OpfsSink.create(fileName);
    } catch {
      /* fall through */
    }
  }

  return new MemorySink(mime);
}

/** Strips path separators and characters the filesystem will reject. */
function sanitise(name: string): string {
  return name.replace(/[/\\?%*:|"<> -]/g, '_').slice(0, 180) || 'file';
}
