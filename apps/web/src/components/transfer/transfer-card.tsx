'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import {
  ArrowDownToLine,
  Check,
  Download,
  Pause,
  Play,
  RotateCcw,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { formatBytes, formatPercent, truncateMiddle } from '@/lib/format';
import { iconForFile, tintForFile } from '@/lib/file-icons';
import { cn } from '@/lib/utils';
import type { TransferItem, TransferStatus } from '@/types/transfer';

interface TransferCardProps {
  item: TransferItem;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
}

const STATUS_BADGE: Record<TransferStatus, { label: string; variant: 'default' | 'success' | 'warning' | 'destructive' | 'muted' }> = {
  queued: { label: 'Queued', variant: 'muted' },
  offered: { label: 'Waiting to be accepted', variant: 'default' },
  transferring: { label: 'Transferring', variant: 'default' },
  paused: { label: 'Paused', variant: 'warning' },
  completed: { label: 'Done', variant: 'success' },
  failed: { label: 'Failed', variant: 'destructive' },
  declined: { label: 'Declined', variant: 'destructive' },
  cancelled: { label: 'Cancelled', variant: 'muted' },
};

export function TransferCard({ item, onPause, onResume, onCancel }: TransferCardProps) {
  const Icon = iconForFile(item.name, item.mime);
  const tint = tintForFile(item.name, item.mime);
  const badge = STATUS_BADGE[item.status];

  const fraction = item.size > 0 ? item.bytesTransferred / item.size : item.status === 'completed' ? 1 : 0;
  const active = item.status === 'transferring' || item.status === 'paused';
  const finished = item.status === 'completed';

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
      className="glass rounded-2xl p-4"
    >
      <div className="flex items-start gap-3.5">
        <span className={cn('grid size-11 shrink-0 place-items-center rounded-xl', tint)}>
          <Icon className="size-5" aria-hidden="true" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium" title={item.relativePath ?? item.name}>
                {truncateMiddle(item.name, 44)}
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                {item.direction === 'send' ? (
                  <Upload className="size-3" aria-hidden="true" />
                ) : (
                  <ArrowDownToLine className="size-3" aria-hidden="true" />
                )}
                <span className="tabular">{formatBytes(item.size)}</span>
                {active && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular">
                      {formatBytes(item.bytesTransferred)} sent
                    </span>
                  </>
                )}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {active && (
                <>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={item.status === 'paused' ? onResume : onPause}
                    aria-label={item.status === 'paused' ? `Resume ${item.name}` : `Pause ${item.name}`}
                  >
                    {item.status === 'paused' ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={onCancel}
                    aria-label={`Cancel ${item.name}`}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </>
              )}
              {item.status === 'failed' && (
                <Button variant="ghost" size="icon-sm" onClick={onResume} aria-label={`Retry ${item.name}`}>
                  <RotateCcw aria-hidden="true" />
                </Button>
              )}
              {finished && (
                <span
                  className="grid size-8 place-items-center rounded-full bg-[var(--success)]/14 text-[var(--success)]"
                  aria-hidden="true"
                >
                  <Check className="size-4" />
                </span>
              )}
              {(item.status === 'failed' || item.status === 'declined') && (
                <span className="text-destructive" aria-hidden="true">
                  <XCircle className="size-4" />
                </span>
              )}
            </div>
          </div>

          {active && (
            <div className="mt-2.5">
              <Progress
                value={fraction}
                label={`${item.name}: ${formatPercent(fraction)} complete`}
                className="h-1.5"
              />
              <p className="mt-1.5 text-right text-xs tabular text-muted-foreground">
                {formatPercent(fraction)}
              </p>
            </div>
          )}

          {!active && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge variant={badge.variant}>{badge.label}</Badge>
              {item.errorMessage && (
                <span className="text-xs text-muted-foreground">{item.errorMessage}</span>
              )}
              {finished && item.direction === 'receive' && <SaveAction item={item} />}
            </div>
          )}
        </div>
      </div>
    </motion.li>
  );
}

/**
 * What the receiver does with a finished file.
 *
 * When the File System Access sink was used the bytes are already at the
 * location the user picked, so offering a "download" would be misleading —
 * we confirm instead. Otherwise we hand over a download link.
 */
function SaveAction({ item }: { item: TransferItem }) {
  const result = item.result;
  if (!result) return null;

  if (result.saved) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--success)]">
        <Check className="size-3.5" aria-hidden="true" />
        Saved to your device
      </span>
    );
  }

  if (!result.url) return null;

  return (
    <Button asChild size="sm" variant="glass" className="h-8 gap-1.5 text-xs">
      {/* `download` carries the original name; the object URL has none. */}
      <a href={result.url} download={item.name}>
        <Download className="size-3.5" aria-hidden="true" />
        Save file
      </a>
    </Button>
  );
}
