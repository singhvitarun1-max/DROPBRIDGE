'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import { Unplug } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { ConnectionBadge } from '@/components/device/connection-badge';
import { DeviceCard } from '@/components/device/device-card';
import { PairingPanel } from '@/components/pairing/pairing-panel';
import { DropZone } from '@/components/transfer/drop-zone';
import { IncomingOfferDialog } from '@/components/transfer/incoming-offer-dialog';
import { TransferQueue } from '@/components/transfer/transfer-queue';
import { SessionProvider, useSession } from '@/contexts/session-context';
import { TransferProvider, useTransfer } from '@/contexts/transfer-context';
import { useSettings } from '@/contexts/settings-context';
import { PHASE_COPY } from '@/types/session';

export function ShareClient() {
  return (
    <SessionProvider>
      <TransferProvider>
        <ShareSurface />
      </TransferProvider>
    </SessionProvider>
  );
}

function ShareSurface() {
  const { phase, peer, linkKind, leave } = useSession();
  const { deviceInfo } = useSettings();
  const { toast } = useToast();
  const {
    items,
    progress,
    pendingOffer,
    sinkKind,
    canTransfer,
    sendFiles,
    acceptOffer,
    declineOffer,
    pause,
    resume,
    cancel,
    clearFinished,
  } = useTransfer();

  const paired = phase === 'connected' || phase === 'reconnecting';

  const handleFiles = React.useCallback(
    (files: File[]) => {
      if (!canTransfer) {
        toast({ title: 'Not connected', description: 'Pair a device first.', variant: 'warning' });
        return;
      }
      void sendFiles(files);
    },
    [canTransfer, sendFiles, toast],
  );

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-24 pt-10 sm:px-6">
      <header className="mb-8 text-center">
        <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
          {paired ? 'Connected' : 'Share files'}
        </h1>
        <p className="mx-auto mt-2 max-w-md text-pretty text-sm text-muted-foreground">
          {PHASE_COPY[phase].hint}
        </p>
        <ConnectionBadge phase={phase} linkKind={linkKind} className="mt-4" />
      </header>

      {paired && peer ? (
        <motion.section
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          aria-label="Transfer"
        >
          <div className="glass mx-auto flex max-w-xl items-center justify-center gap-8 rounded-3xl p-6 sm:gap-14 sm:p-8">
            <DeviceCard device={deviceInfo} isSelf />
            <div
              className="h-px flex-1 bg-gradient-to-r from-transparent via-[var(--success)] to-transparent"
              aria-hidden="true"
            />
            <DeviceCard device={peer.device} />
          </div>

          <div className="mt-6">
            <DropZone onFiles={handleFiles} disabled={!canTransfer} />
          </div>

          <TransferQueue
            items={items}
            progress={progress}
            onPause={pause}
            onResume={resume}
            onCancel={cancel}
            onClearFinished={clearFinished}
          />

          <div className="mt-8 text-center">
            <Button variant="ghost" size="sm" className="gap-2" onClick={leave}>
              <Unplug aria-hidden="true" />
              Disconnect
            </Button>
          </div>
        </motion.section>
      ) : (
        <PairingPanel />
      )}

      <IncomingOfferDialog
        offer={pendingOffer}
        sinkKind={sinkKind}
        onAccept={() => void acceptOffer()}
        onDecline={declineOffer}
      />
    </div>
  );
}
