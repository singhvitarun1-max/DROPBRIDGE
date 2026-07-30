'use client';

import * as React from 'react';
import { MEMORY_SINK_WARN_BYTES } from '@dropbridge/protocol';
import { throttle } from '@/lib/utils';
import { TransferEngine } from '@/services/transfer/engine';
import { RateEstimator } from '@/services/transfer/rate';
import { bestAvailableSink, requestSaveHandle, supportsFileSystemAccess } from '@/services/storage/sinks';
import { historyStore } from '@/services/storage/history';
import { recentDevices } from '@/services/storage/devices';
import {
  EMPTY_PROGRESS,
  isTerminal,
  type SinkKind,
  type TransferBatch,
  type TransferItem,
  type TransferProgress,
} from '@/types/transfer';
import { useSession } from './session-context';
import { useSettings } from './settings-context';
import { useToast } from '@/components/ui/toast';
import { useNotifications } from '@/hooks/use-notifications';

interface TransferContextValue {
  items: TransferItem[];
  /** The offer currently awaiting an accept/decline decision. */
  pendingOffer: TransferBatch | null;
  /** Aggregate across everything still moving. */
  progress: TransferProgress;
  sinkKind: SinkKind;
  /** True when only the in-memory sink is available, so size matters. */
  memoryConstrained: boolean;
  canTransfer: boolean;

  sendFiles: (files: File[]) => Promise<void>;
  acceptOffer: () => Promise<void>;
  declineOffer: () => void;
  pause: (batchId: string) => void;
  resume: (batchId: string) => void;
  cancel: (batchId: string, fileId?: number) => void;
  clearFinished: () => void;
}

const TransferContext = React.createContext<TransferContextValue | null>(null);

/** UI refresh cap for progress. 10/s is smooth and costs almost nothing. */
const PROGRESS_TICK_MS = 100;

export function TransferProvider({ children }: { children: React.ReactNode }) {
  const { transport, peer, phase } = useSession();
  const { settings } = useSettings();
  const { toast } = useToast();
  const { notify } = useNotifications();

  const [items, setItems] = React.useState<TransferItem[]>([]);
  const [pendingOffer, setPendingOffer] = React.useState<TransferBatch | null>(null);
  const [progress, setProgress] = React.useState<TransferProgress>(EMPTY_PROGRESS);
  const [sinkKind, setSinkKind] = React.useState<SinkKind>('memory');

  const engineRef = React.useRef<TransferEngine | null>(null);
  const rateRef = React.useRef(new RateEstimator());
  /**
   * Byte counters live outside React state.
   *
   * At 64 KiB chunks a fast link produces thousands of progress events per
   * second; routing each through setState would spend the whole frame budget
   * on reconciliation. The ref is the source of truth and a throttled effect
   * publishes it.
   */
  const bytesRef = React.useRef(new Map<string, number>());
  /** Keyed by direction + wire id, which is stable before the item exists. */
  const settingsRef = React.useRef(settings);
  settingsRef.current = settings;

  React.useEffect(() => setSinkKind(bestAvailableSink()), []);

  /* ---------------------------------------------------------------------- */
  /* Engine lifecycle — one per transport                                   */
  /* ---------------------------------------------------------------------- */

  React.useEffect(() => {
    if (!transport) {
      engineRef.current?.close();
      engineRef.current = null;
      return;
    }

    const engine = new TransferEngine(transport, peer?.device.name);
    engineRef.current = engine;

    const publishProgress = throttle(() => {
      setItems((current) => {
        let changed = false;
        const next = current.map((item) => {
          const bytes = bytesRef.current.get(trackKey(item.direction, item.fileId));
          if (bytes === undefined || bytes === item.bytesTransferred) return item;
          changed = true;
          return { ...item, bytesTransferred: bytes };
        });
        // Returning the same reference when nothing moved skips the re-render
        // entirely, which matters because this fires ten times a second.
        return changed ? next : current;
      });
    }, PROGRESS_TICK_MS);

    const offs = [
      engine.on('item', (incoming) => {
        setItems((current) => {
          const index = current.findIndex(
            (item) => item.fileId === incoming.fileId && item.direction === incoming.direction,
          );
          if (index === -1) return [...current, incoming];

          const next = [...current];
          const previous = next[index];
          // Keep the live byte counter; `incoming` only carries a status change.
          next[index] = { ...incoming, bytesTransferred: previous?.bytesTransferred ?? 0 };
          return next;
        });
      }),

      engine.on('progress', (fileId, direction, bytes) => {
        bytesRef.current.set(trackKey(direction, fileId), bytes);
        publishProgress();
      }),

      engine.on('offer', (batch) => {
        // Auto-accept is opt-in and never applies to the picker path, which
        // needs a real click to open the save dialog.
        if (settingsRef.current.autoAccept) {
          engine.acceptBatch(batch.batchId);
          return;
        }
        setPendingOffer(batch);
      }),

      engine.on('complete', (item) => {
        publishProgress.flush();
        historyStore.add({
          id: item.id,
          name: item.name,
          size: item.size,
          direction: item.direction,
          status: 'completed',
          deviceName: peer?.device.name ?? 'Unknown device',
          completedAt: Date.now(),
        });
        if (peer) recentDevices.countTransfer(peer.device);

        void notify(
          item.direction === 'receive' ? 'File received' : 'File sent',
          `${item.name} finished transferring.`,
        );
      }),

      engine.on('failure', (_fileId, message) => {
        toast({ title: 'Transfer failed', description: message, variant: 'error' });
        void notify('Transfer failed', message);
      }),
    ];

    return () => {
      publishProgress.cancel();
      for (const off of offs) off();
      engine.close();
      engineRef.current = null;
    };
  }, [transport, peer, toast, notify]);

  /* Reset everything when the peer goes away. */
  React.useEffect(() => {
    if (phase !== 'disconnected' && phase !== 'idle') return;
    setPendingOffer(null);
    rateRef.current.reset();
  }, [phase]);

  /* ---------------------------------------------------------------------- */
  /* Aggregate progress                                                     */
  /* ---------------------------------------------------------------------- */

  React.useEffect(() => {
    const active = items.filter((item) => !isTerminal(item.status));
    if (active.length === 0) {
      rateRef.current.pause();
      setProgress((current) => (current === EMPTY_PROGRESS ? current : EMPTY_PROGRESS));
      return;
    }

    const totalBytes = active.reduce((sum, item) => sum + item.size, 0);
    const bytesTransferred = active.reduce((sum, item) => sum + item.bytesTransferred, 0);

    rateRef.current.update(bytesTransferred);

    setProgress({
      bytesTransferred,
      totalBytes,
      fraction: totalBytes > 0 ? bytesTransferred / totalBytes : 0,
      bytesPerSecond: rateRef.current.bytesPerSecond,
      etaSeconds: rateRef.current.etaSeconds(totalBytes),
    });
  }, [items]);

  /* ---------------------------------------------------------------------- */
  /* Actions                                                                */
  /* ---------------------------------------------------------------------- */

  const sendFiles = React.useCallback(
    async (files: File[]) => {
      const engine = engineRef.current;
      if (!engine || files.length === 0) return;
      await engine.sendFiles(files);
    },
    [],
  );

  const acceptOffer = React.useCallback(async () => {
    const engine = engineRef.current;
    const offer = pendingOffer;
    if (!engine || !offer) return;

    setPendingOffer(null);

    // The save picker must be opened from this click. Awaiting anything before
    // the first showSaveFilePicker call would spend the user gesture and the
    // browser would reject it.
    let handles: Map<number, FileSystemFileHandle> | undefined;
    if (supportsFileSystemAccess() && settingsRef.current.autoDownload) {
      handles = new Map();
      for (const file of offer.files) {
        const handle = await requestSaveHandle(file.name);
        if (handle) handles.set(file.fileId, handle);
      }
    }

    engine.acceptBatch(offer.batchId, handles);
  }, [pendingOffer]);

  const declineOffer = React.useCallback(() => {
    const engine = engineRef.current;
    if (!engine || !pendingOffer) return;
    engine.declineBatch(pendingOffer.batchId);
    setPendingOffer(null);
  }, [pendingOffer]);

  const pause = React.useCallback((batchId: string) => engineRef.current?.pause(batchId), []);
  const resume = React.useCallback((batchId: string) => engineRef.current?.resume(batchId), []);
  const cancel = React.useCallback(
    (batchId: string, fileId?: number) => engineRef.current?.cancel(batchId, fileId),
    [],
  );

  const clearFinished = React.useCallback(() => {
    setItems((current) => {
      for (const item of current) {
        if (isTerminal(item.status)) bytesRef.current.delete(trackKey(item.direction, item.fileId));
      }
      return current.filter((item) => !isTerminal(item.status));
    });
  }, []);

  const value = React.useMemo(
    () => ({
      items,
      pendingOffer,
      progress,
      sinkKind,
      memoryConstrained: sinkKind === 'memory',
      canTransfer: phase === 'connected' && Boolean(transport),
      sendFiles,
      acceptOffer,
      declineOffer,
      pause,
      resume,
      cancel,
      clearFinished,
    }),
    [
      items,
      pendingOffer,
      progress,
      sinkKind,
      phase,
      transport,
      sendFiles,
      acceptOffer,
      declineOffer,
      pause,
      resume,
      cancel,
      clearFinished,
    ],
  );

  return <TransferContext.Provider value={value}>{children}</TransferContext.Provider>;
}

export function useTransfer(): TransferContextValue {
  const context = React.useContext(TransferContext);
  if (!context) throw new Error('useTransfer must be used inside <TransferProvider>');
  return context;
}

function trackKey(direction: 'send' | 'receive', fileId: number): string {
  return `${direction}:${fileId}`;
}

export { MEMORY_SINK_WARN_BYTES };
