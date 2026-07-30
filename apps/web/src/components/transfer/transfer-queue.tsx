'use client';

import { AnimatePresence } from 'framer-motion';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { formatBytes, formatEta, formatPercent, formatSpeed } from '@/lib/format';
import { isTerminal, type TransferItem, type TransferProgress } from '@/types/transfer';
import { TransferCard } from './transfer-card';

interface TransferQueueProps {
  items: TransferItem[];
  progress: TransferProgress;
  onPause: (batchId: string) => void;
  onResume: (batchId: string) => void;
  onCancel: (batchId: string, fileId: number) => void;
  onClearFinished: () => void;
}

export function TransferQueue({
  items,
  progress,
  onPause,
  onResume,
  onCancel,
  onClearFinished,
}: TransferQueueProps) {
  if (items.length === 0) return null;

  const active = items.filter((item) => !isTerminal(item.status));
  const finished = items.length - active.length;

  return (
    <section className="mt-8" aria-labelledby="queue-heading">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="queue-heading" className="text-sm font-semibold tracking-tight">
          Transfers
          <span className="ml-2 text-xs font-normal text-muted-foreground tabular">
            {active.length > 0 ? `${active.length} active` : `${items.length} total`}
          </span>
        </h2>

        {finished > 0 && (
          <Button variant="ghost" size="sm" className="gap-2 text-xs" onClick={onClearFinished}>
            <Trash2 className="size-3.5" aria-hidden="true" />
            Clear finished
          </Button>
        )}
      </div>

      {active.length > 0 && <OverallProgress progress={progress} count={active.length} />}

      <ul className="mt-3 flex max-h-[26rem] flex-col gap-2.5 overflow-y-auto scroll-slim pr-1">
        <AnimatePresence initial={false}>
          {items.map((item) => (
            <TransferCard
              key={`${item.direction}-${item.fileId}`}
              item={item}
              onPause={() => onPause(item.batchId)}
              onResume={() => onResume(item.batchId)}
              onCancel={() => onCancel(item.batchId, item.fileId)}
            />
          ))}
        </AnimatePresence>
      </ul>
    </section>
  );
}

/** Aggregate bar with the numbers people actually watch: %, speed, time left. */
function OverallProgress({ progress, count }: { progress: TransferProgress; count: number }) {
  return (
    <div className="glass rounded-2xl p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium tabular">{formatPercent(progress.fraction)}</p>
        <p className="text-xs text-muted-foreground tabular">
          {formatBytes(progress.bytesTransferred)} of {formatBytes(progress.totalBytes)}
        </p>
      </div>

      <Progress
        value={progress.fraction}
        label={`Overall transfer progress across ${count} file${count === 1 ? '' : 's'}`}
        className="mt-2.5"
      />

      <div className="mt-2.5 flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <span className="tabular">{formatSpeed(progress.bytesPerSecond)}</span>
        <span className="tabular">{formatEta(progress.etaSeconds)}</span>
      </div>

      {/*
        Announced only at 10% milestones. The bar updates ten times a second;
        pointing a live region at the exact figure would make a screen reader
        talk continuously for the entire length of the transfer.
      */}
      <span className="sr-only" role="status" aria-live="polite">
        {`Transfer ${Math.floor(progress.fraction * 10) * 10}% complete`}
      </span>
    </div>
  );
}
