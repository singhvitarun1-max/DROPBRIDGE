'use client';

import { motion } from 'framer-motion';
import { Cloud, Loader2, Radio, ShieldCheck, WifiOff, XCircle } from 'lucide-react';
import type { TransportKind } from '@dropbridge/protocol';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { PHASE_COPY, type ConnectionPhase } from '@/types/session';

interface ConnectionBadgeProps {
  phase: ConnectionPhase;
  linkKind?: TransportKind | null;
  className?: string;
}

const STYLES: Record<ConnectionPhase, string> = {
  idle: 'text-muted-foreground bg-muted',
  connecting: 'text-primary bg-primary/12',
  searching: 'text-primary bg-primary/12',
  pairing: 'text-primary bg-primary/12',
  connected: 'text-[var(--success)] bg-[var(--success)]/14',
  reconnecting: 'text-[var(--warning)] bg-[var(--warning)]/16',
  disconnected: 'text-muted-foreground bg-muted',
  error: 'text-destructive bg-destructive/14',
};

const BUSY: ConnectionPhase[] = ['connecting', 'searching', 'pairing', 'reconnecting'];

const LINK_COPY: Record<TransportKind, { label: string; detail: string }> = {
  'webrtc-direct': {
    label: 'Direct',
    detail: 'Files travel straight between the two devices, encrypted end to end.',
  },
  'webrtc-relay': {
    label: 'TURN',
    detail:
      'A direct route was not available, so traffic passes through your TURN server. Still encrypted end to end.',
  },
  'server-relay': {
    label: 'Relay',
    detail:
      'WebRTC could not connect on this network, so chunks are passing through the DropBridge server. Nothing is stored, but the bytes are not end-to-end encrypted on this path.',
  },
};

export function ConnectionBadge({ phase, linkKind, className }: ConnectionBadgeProps) {
  const copy = PHASE_COPY[phase];
  const busy = BUSY.includes(phase);

  return (
    <div className={cn('flex flex-wrap items-center justify-center gap-2', className)}>
      {/* `status` + polite live region: the phase changes on its own, so a
          screen-reader user needs to hear it without having focus anywhere. */}
      <span
        role="status"
        aria-live="polite"
        className={cn(
          'inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium',
          STYLES[phase],
        )}
      >
        {busy ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        ) : phase === 'connected' ? (
          <motion.span
            className="size-2 rounded-full bg-current"
            animate={{ opacity: [1, 0.35, 1] }}
            transition={{ duration: 2.4, repeat: Number.POSITIVE_INFINITY }}
            aria-hidden="true"
          />
        ) : phase === 'error' ? (
          <XCircle className="size-3.5" aria-hidden="true" />
        ) : (
          <WifiOff className="size-3.5" aria-hidden="true" />
        )}
        {copy.label}
      </span>

      {phase === 'connected' && linkKind && <LinkBadge kind={linkKind} />}
    </div>
  );
}

function LinkBadge({ kind }: { kind: TransportKind }) {
  const { label, detail } = LINK_COPY[kind];
  const Icon = kind === 'server-relay' ? Cloud : kind === 'webrtc-relay' ? Radio : ShieldCheck;
  const warn = kind === 'server-relay';

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium',
            warn
              ? 'bg-[var(--warning)]/16 text-[var(--warning)]'
              : 'bg-muted text-muted-foreground',
          )}
          aria-label={`Connection type: ${label}. ${detail}`}
        >
          <Icon className="size-3.5" aria-hidden="true" />
          {label}
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-64 text-pretty">{detail}</TooltipContent>
    </Tooltip>
  );
}
