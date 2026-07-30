import { z } from 'zod';
import { LocalStore } from './local-store';

export const historyEntrySchema = z.object({
  id: z.string(),
  name: z.string(),
  size: z.number(),
  direction: z.enum(['send', 'receive']),
  status: z.enum(['completed', 'failed', 'cancelled', 'declined']),
  deviceName: z.string(),
  completedAt: z.number(),
});

export type HistoryEntry = z.infer<typeof historyEntrySchema>;

/**
 * Bounded on purpose. History exists so someone can check "did that photo
 * actually arrive?", not as an archive — and localStorage has a hard quota
 * that an unbounded list would eventually hit, taking settings down with it.
 */
const MAX_ENTRIES = 200;

const store = new LocalStore<HistoryEntry[]>(
  'dropbridge:history:v1',
  z.array(historyEntrySchema).max(MAX_ENTRIES * 2),
  [],
);

export const historyStore = {
  list(): HistoryEntry[] {
    return store.read().sort((a, b) => b.completedAt - a.completedAt);
  },

  add(entry: HistoryEntry): HistoryEntry[] {
    const next = [entry, ...store.read().filter((e) => e.id !== entry.id)].slice(0, MAX_ENTRIES);
    store.write(next);
    return next;
  },

  remove(id: string): HistoryEntry[] {
    const next = store.read().filter((entry) => entry.id !== id);
    store.write(next);
    return next;
  },

  clear(): void {
    store.clear();
  },

  subscribe(onChange: (entries: HistoryEntry[]) => void): () => void {
    return store.subscribe(onChange);
  },
};
