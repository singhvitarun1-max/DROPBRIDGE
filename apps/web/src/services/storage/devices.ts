import { z } from 'zod';
import { deviceKindSchema, type DeviceInfo } from '@dropbridge/protocol';
import { LocalStore } from './local-store';

export const recentDeviceSchema = z.object({
  /** Stable per-device identity derived from the name+platform pair. */
  id: z.string(),
  name: z.string(),
  kind: deviceKindSchema,
  platform: z.string(),
  browser: z.string(),
  lastSeen: z.number(),
  transfers: z.number().default(0),
});

export type RecentDevice = z.infer<typeof recentDeviceSchema>;

const MAX_RECENT = 8;

const store = new LocalStore<RecentDevice[]>(
  'dropbridge:recent-devices:v1',
  z.array(recentDeviceSchema).max(64),
  [],
);

/**
 * Socket ids are per-connection, so they cannot identify a device across
 * sessions. Name + platform is the most stable thing we actually have, and the
 * only cost of a collision is two similar devices sharing a history row.
 */
function identify(device: DeviceInfo): string {
  return `${device.name}::${device.platform}`.toLowerCase();
}

export const recentDevices = {
  list(): RecentDevice[] {
    return store.read().sort((a, b) => b.lastSeen - a.lastSeen);
  },

  /** Records a successful pairing, bumping the device to the top of the list. */
  remember(device: DeviceInfo, now = Date.now()): RecentDevice[] {
    const id = identify(device);
    const existing = store.read();
    const previous = existing.find((entry) => entry.id === id);

    const updated: RecentDevice = {
      id,
      name: device.name,
      kind: device.kind,
      platform: device.platform,
      browser: device.browser,
      lastSeen: now,
      transfers: previous?.transfers ?? 0,
    };

    const next = [updated, ...existing.filter((entry) => entry.id !== id)].slice(0, MAX_RECENT);
    store.write(next);
    return next;
  },

  /** Called when a transfer completes, so the list can show "12 transfers". */
  countTransfer(device: DeviceInfo, count = 1): void {
    const id = identify(device);
    const next = store.read().map((entry) =>
      entry.id === id ? { ...entry, transfers: entry.transfers + count, lastSeen: Date.now() } : entry,
    );
    store.write(next);
  },

  forget(id: string): RecentDevice[] {
    const next = store.read().filter((entry) => entry.id !== id);
    store.write(next);
    return next;
  },

  clear(): void {
    store.clear();
  },

  subscribe(onChange: (devices: RecentDevice[]) => void): () => void {
    return store.subscribe(onChange);
  },
};
