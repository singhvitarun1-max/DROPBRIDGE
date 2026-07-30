import type { z } from 'zod';

/**
 * Typed, validated localStorage.
 *
 * Everything DropBridge persists is user-owned and lives only on the device, so
 * localStorage is the right store. The schema is enforced on read because the
 * value may have been written by an older build — or edited by hand — and a
 * malformed blob must degrade to defaults rather than crash the app on boot.
 */
export class LocalStore<T> {
  private readonly key: string;
  /**
   * The input type is `unknown`, not `T`. Schemas here use `.default()`, so
   * what they accept is deliberately looser than what they produce — pinning
   * both ends to `T` would reject every schema with a default in it.
   */
  private readonly schema: z.ZodType<T, z.ZodTypeDef, unknown>;
  private readonly fallback: T;

  constructor(key: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>, fallback: T) {
    this.key = key;
    this.schema = schema;
    this.fallback = fallback;
  }

  read(): T {
    // Runs during SSR and in private-mode Safari, where storage access throws.
    if (typeof window === 'undefined') return this.fallback;

    try {
      const raw = window.localStorage.getItem(this.key);
      if (raw === null) return this.fallback;

      const parsed = this.schema.safeParse(JSON.parse(raw));
      if (!parsed.success) {
        window.localStorage.removeItem(this.key);
        return this.fallback;
      }
      return parsed.data;
    } catch {
      return this.fallback;
    }
  }

  write(value: T): boolean {
    if (typeof window === 'undefined') return false;

    try {
      window.localStorage.setItem(this.key, JSON.stringify(value));
      return true;
    } catch {
      // Quota exceeded, or storage blocked. The app stays usable; the value
      // simply does not survive a reload.
      return false;
    }
  }

  clear(): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.removeItem(this.key);
    } catch {
      /* nothing to do */
    }
  }

  /** Fires when another tab changes this key, so open tabs stay in sync. */
  subscribe(onChange: (value: T) => void): () => void {
    if (typeof window === 'undefined') return () => {};

    const handler = (event: StorageEvent) => {
      if (event.key !== this.key) return;
      onChange(this.read());
    };

    window.addEventListener('storage', handler);
    return () => window.removeEventListener('storage', handler);
  }
}
