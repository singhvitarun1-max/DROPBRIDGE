'use client';

import * as React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDownToLine, Clock, Inbox, Trash2, Upload, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatBytes, formatDateTime, formatRelativeTime, truncateMiddle } from '@/lib/format';
import { iconForFile, tintForFile } from '@/lib/file-icons';
import { cn } from '@/lib/utils';
import { historyStore, type HistoryEntry } from '@/services/storage/history';
import { recentDevices, type RecentDevice } from '@/services/storage/devices';
import { deviceIcon } from '@/components/device/device-icon';

export function HistoryClient() {
  const [entries, setEntries] = React.useState<HistoryEntry[]>([]);
  const [devices, setDevices] = React.useState<RecentDevice[]>([]);
  const [hydrated, setHydrated] = React.useState(false);

  React.useEffect(() => {
    setEntries(historyStore.list());
    setDevices(recentDevices.list());
    setHydrated(true);

    // Keep two open tabs consistent with each other.
    const offHistory = historyStore.subscribe((next) =>
      setEntries([...next].sort((a, b) => b.completedAt - a.completedAt)),
    );
    const offDevices = recentDevices.subscribe(setDevices);
    return () => {
      offHistory();
      offDevices();
    };
  }, []);

  if (!hydrated) return <HistorySkeleton />;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-24 pt-10 sm:px-6">
      <header className="mb-8">
        <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">History</h1>
        <p className="mt-2 text-pretty text-sm text-muted-foreground">
          Kept on this device only. Nothing about your transfers ever reaches a server.
        </p>
      </header>

      {devices.length > 0 && (
        <section className="mb-10" aria-labelledby="recent-devices-heading">
          <h2 id="recent-devices-heading" className="mb-3 text-sm font-semibold tracking-tight">
            Recent devices
          </h2>
          <ul className="flex flex-wrap gap-2.5">
            <AnimatePresence initial={false}>
              {devices.map((device) => {
                const Icon = deviceIcon(device.kind, device.platform);
                return (
                  <motion.li
                    key={device.id}
                    layout
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="glass group flex items-center gap-3 rounded-2xl py-2.5 pl-3 pr-2.5"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{device.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {device.transfers > 0
                          ? `${device.transfers} transfer${device.transfers === 1 ? '' : 's'}`
                          : formatRelativeTime(device.lastSeen)}
                      </span>
                    </span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setDevices(recentDevices.forget(device.id))}
                      aria-label={`Forget ${device.name}`}
                    >
                      <X aria-hidden="true" />
                    </Button>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        </section>
      )}

      <section aria-labelledby="transfers-heading">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="transfers-heading" className="text-sm font-semibold tracking-tight">
            Transfers
            {entries.length > 0 && (
              <span className="ml-2 text-xs font-normal text-muted-foreground tabular">
                {entries.length}
              </span>
            )}
          </h2>
          {entries.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="gap-2 text-xs"
              onClick={() => {
                historyStore.clear();
                setEntries([]);
              }}
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              Clear history
            </Button>
          )}
        </div>

        {entries.length === 0 ? (
          <EmptyState />
        ) : (
          <ul className="flex flex-col gap-2.5">
            <AnimatePresence initial={false}>
              {entries.map((entry) => (
                <HistoryRow
                  key={entry.id}
                  entry={entry}
                  onRemove={() => setEntries(historyStore.remove(entry.id))}
                />
              ))}
            </AnimatePresence>
          </ul>
        )}
      </section>
    </div>
  );
}

function HistoryRow({ entry, onRemove }: { entry: HistoryEntry; onRemove: () => void }) {
  const Icon = iconForFile(entry.name);

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: 20 }}
      className="glass flex items-center gap-3.5 rounded-2xl p-3.5"
    >
      <span
        className={cn('grid size-10 shrink-0 place-items-center rounded-xl', tintForFile(entry.name))}
      >
        <Icon className="size-4.5" aria-hidden="true" />
      </span>

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium" title={entry.name}>
          {truncateMiddle(entry.name, 40)}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            {entry.direction === 'send' ? (
              <Upload className="size-3" aria-hidden="true" />
            ) : (
              <ArrowDownToLine className="size-3" aria-hidden="true" />
            )}
            {entry.direction === 'send' ? 'Sent to' : 'From'} {entry.deviceName}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular">{formatBytes(entry.size)}</span>
          <span aria-hidden="true">·</span>
          <time dateTime={new Date(entry.completedAt).toISOString()} title={formatDateTime(entry.completedAt)}>
            {formatRelativeTime(entry.completedAt)}
          </time>
        </p>
      </div>

      <Badge variant={entry.status === 'completed' ? 'success' : 'destructive'}>
        {entry.status === 'completed' ? 'Done' : entry.status}
      </Badge>

      <Button variant="ghost" size="icon-sm" onClick={onRemove} aria-label={`Remove ${entry.name} from history`}>
        <X aria-hidden="true" />
      </Button>
    </motion.li>
  );
}

function EmptyState() {
  return (
    <div className="glass flex flex-col items-center gap-3 rounded-2xl px-6 py-14 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground">
        <Inbox className="size-5" aria-hidden="true" />
      </span>
      <p className="text-sm font-medium">No transfers yet</p>
      <p className="max-w-xs text-pretty text-xs text-muted-foreground">
        Once you send or receive a file it will show up here, stored only on this device.
      </p>
    </div>
  );
}

function HistorySkeleton() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-24 pt-10 sm:px-6">
      <div className="mb-8 flex flex-col gap-3">
        <div className="h-9 w-40 animate-pulse rounded-xl bg-muted" />
        <div className="h-4 w-72 animate-pulse rounded-lg bg-muted" />
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Clock className="size-3.5 animate-pulse" aria-hidden="true" />
        Loading your history…
      </div>
    </div>
  );
}
