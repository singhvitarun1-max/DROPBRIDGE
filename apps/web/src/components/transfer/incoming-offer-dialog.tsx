'use client';

import { AlertTriangle, Check, X } from 'lucide-react';
import { MEMORY_SINK_WARN_BYTES } from '@dropbridge/protocol';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { formatBytes, truncateMiddle } from '@/lib/format';
import { iconForFile, tintForFile } from '@/lib/file-icons';
import { cn } from '@/lib/utils';
import type { SinkKind, TransferBatch } from '@/types/transfer';

interface IncomingOfferDialogProps {
  offer: TransferBatch | null;
  sinkKind: SinkKind;
  onAccept: () => void;
  onDecline: () => void;
}

export function IncomingOfferDialog({
  offer,
  sinkKind,
  onAccept,
  onDecline,
}: IncomingOfferDialogProps) {
  const open = offer !== null;
  const tooBigForMemory =
    sinkKind === 'memory' && (offer?.totalBytes ?? 0) > MEMORY_SINK_WARN_BYTES;

  return (
    <Dialog
      open={open}
      // Closing by any means (Escape, overlay click) is a decline. Leaving the
      // sender waiting on a dialog the receiver dismissed would be worse.
      onOpenChange={(next) => {
        if (!next) onDecline();
      }}
    >
      <DialogContent hideClose className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-center sm:text-left">
            {offer?.fromDeviceName ?? 'A device'} wants to send you{' '}
            {offer?.files.length === 1 ? 'a file' : `${offer?.files.length ?? 0} files`}
          </DialogTitle>
          <DialogDescription className="text-center sm:text-left">
            {formatBytes(offer?.totalBytes ?? 0)} in total
          </DialogDescription>
        </DialogHeader>

        <ul className="mt-4 flex max-h-56 flex-col gap-2 overflow-y-auto scroll-slim">
          {offer?.files.map((file) => {
            const Icon = iconForFile(file.name, file.mime);
            return (
              <li
                key={file.fileId}
                className="flex items-center gap-3 rounded-xl bg-[var(--muted)]/60 p-2.5"
              >
                <span
                  className={cn(
                    'grid size-9 shrink-0 place-items-center rounded-lg',
                    tintForFile(file.name, file.mime),
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" title={file.name}>
                    {truncateMiddle(file.name, 34)}
                  </p>
                  <p className="text-xs text-muted-foreground tabular">{formatBytes(file.size)}</p>
                </div>
              </li>
            );
          })}
        </ul>

        {tooBigForMemory && (
          <p className="mt-4 flex items-start gap-2 rounded-xl bg-[var(--warning)]/12 p-3 text-xs text-pretty text-[var(--warning)]">
            <AlertTriangle className="mt-px size-4 shrink-0" aria-hidden="true" />
            <span>
              This browser can only hold the file in memory, and this transfer is large enough that
              the tab may run out. A desktop Chrome or Edge window can stream it straight to disk.
            </span>
          </p>
        )}

        <DialogFooter className="mt-6">
          <Button variant="outline" size="lg" onClick={onDecline} className="gap-2">
            <X aria-hidden="true" />
            Decline
          </Button>
          <Button size="lg" onClick={onAccept} autoFocus className="gap-2">
            <Check aria-hidden="true" />
            Accept
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
