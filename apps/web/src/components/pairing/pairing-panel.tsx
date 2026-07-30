'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { motion } from 'framer-motion';
import { PAIRING_CODE_LENGTH } from '@dropbridge/protocol';
import { ArrowLeft, Camera, KeyRound, QrCode as QrCodeIcon, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { CodeDisplay } from './code-display';
import { CodeInput } from './code-input';
import { QrCode } from './qr-code';
import { useSession } from '@/contexts/session-context';
import { useSettings } from '@/contexts/settings-context';
import { cn } from '@/lib/utils';

// The scanner pulls in the camera stack and, on non-Chromium browsers, jsQR.
// Loading it only when someone actually opens it keeps that off the critical path.
const QrScanner = dynamic(() => import('./qr-scanner').then((m) => m.QrScanner), {
  ssr: false,
  loading: () => (
    <div className="glass aspect-square w-full max-w-xs animate-pulse rounded-2xl" />
  ),
});

type Mode = 'choose' | 'host' | 'join';

/**
 * Enter-only animation, keyed by mode.
 *
 * Deliberately *not* an AnimatePresence exit transition. Exit animations delay
 * the unmount until they finish, and they finish on requestAnimationFrame —
 * which browsers stop entirely in a hidden tab. Since the whole point of this
 * screen is "press this, then pick up your other device", the tab is very often
 * backgrounded at exactly the moment the panel needs to change. Gating a
 * navigation state change on an animation frame would soft-lock the UI.
 */
const panelMotion = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.25, ease: [0.22, 1, 0.36, 1] as const },
};

export function PairingPanel() {
  const { phase, ready, room, error, host, join, leave, clearError } = useSession();
  const { deviceName } = useSettings();
  const { toast } = useToast();

  const [mode, setMode] = React.useState<Mode>('choose');
  const [code, setCode] = React.useState('');
  const [scanning, setScanning] = React.useState(false);
  const autoJoined = React.useRef(false);

  const busy = phase === 'connecting' || phase === 'pairing';

  /*
   * A ?code= in the URL is what a QR scan resolves to, so honour it once.
   *
   * Gated on `ready` rather than on phase: the socket takes a moment to
   * connect, and firing before then would call join() against a client that
   * does not exist yet — which fails silently and, because the attempt is
   * one-shot, would never be retried.
   */
  React.useEffect(() => {
    if (autoJoined.current || !ready) return;

    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('code')?.replace(/\D/g, '') ?? '';
    if (fromUrl.length !== PAIRING_CODE_LENGTH) return;

    autoJoined.current = true;
    setMode('join');
    setCode(fromUrl);
    void join(fromUrl);
  }, [ready, join]);

  /* Surface pairing failures as a toast and let the user correct the code. */
  React.useEffect(() => {
    if (!error) return;
    toast({ title: 'Could not pair', description: error.message, variant: 'error' });

    if (error.code === 'INVALID_CODE' || error.code === 'ROOM_EXPIRED' || error.code === 'ROOM_FULL') {
      setCode('');
      clearError();
    }
  }, [error, toast, clearError]);

  const startHosting = React.useCallback(() => {
    setMode('host');
    void host();
  }, [host]);

  const handleScan = React.useCallback(
    (value: string) => {
      // The QR encodes a full URL; a hand-typed code is bare digits.
      const scanned = (/(?:code=)(\d{6})/.exec(value)?.[1] ?? value).replace(/\D/g, '');
      if (scanned.length !== PAIRING_CODE_LENGTH) {
        toast({ title: 'That QR code is not a DropBridge code', variant: 'warning' });
        return;
      }
      setScanning(false);
      setCode(scanned);
      void join(scanned);
    },
    [join, toast],
  );

  const back = React.useCallback(() => {
    leave();
    setMode('choose');
    setCode('');
    setScanning(false);
  }, [leave]);

  const pairingUrl = React.useMemo(() => {
    if (!room?.code) return '';
    const origin = typeof window === 'undefined' ? '' : window.location.origin;
    return `${origin}/share?code=${room.code}`;
  }, [room?.code]);

  return (
    <div className="glass mx-auto w-full max-w-xl rounded-3xl p-6 sm:p-8">
      {/* Keying on `mode` remounts the child, which replays `initial → animate`. */}
      <motion.div key={mode} {...panelMotion}>
        {mode === 'choose' && (
          <div className="text-center">
            <h2 className="text-2xl font-semibold tracking-tight">Pair your devices</h2>
            <p className="mx-auto mt-2 max-w-sm text-pretty text-sm text-muted-foreground">
              You are <span className="font-medium text-foreground">{deviceName}</span>. Open
              DropBridge on the other device to connect them.
            </p>

            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              <ChoiceCard
                icon={<QrCodeIcon className="size-5" />}
                title="Show a code"
                body="Display a code and QR for the other device to scan."
                onClick={startHosting}
                disabled={busy || !ready}
              />
              <ChoiceCard
                icon={<KeyRound className="size-5" />}
                title="Enter a code"
                body="Type the six digits, or scan the QR with your camera."
                onClick={() => setMode('join')}
                disabled={busy}
              />
            </div>
          </div>
        )}

        {mode === 'host' && (
          <div className="flex flex-col items-center text-center">
            <BackButton onClick={back} />

            <h2 className="mt-2 text-2xl font-semibold tracking-tight">
              Open DropBridge on your other device
            </h2>
            <p className="mt-2 max-w-sm text-pretty text-sm text-muted-foreground">
              Scan this QR code, or enter the six digits below.
            </p>

            {room?.code ? (
              <>
                <div className="mt-7">
                  <QrCode value={pairingUrl} size={188} />
                </div>
                <div className="mt-7 w-full">
                  <CodeDisplay code={room.code} expiresAt={room.expiresAt} />
                </div>
              </>
            ) : (
              <div className="mt-8 flex flex-col items-center gap-4">
                <div className="glass size-52 animate-pulse rounded-2xl" />
                <p className="text-sm text-muted-foreground">Generating your code…</p>
              </div>
            )}
          </div>
        )}

        {mode === 'join' && (
          <div className="flex flex-col items-center text-center">
            <BackButton onClick={back} />

            <h2 className="mt-2 text-2xl font-semibold tracking-tight">Enter the pairing code</h2>
            <p className="mt-2 max-w-sm text-pretty text-sm text-muted-foreground">
              It is showing on the other device right now.
            </p>

            {scanning ? (
              <div className="mt-7 flex w-full flex-col items-center">
                <QrScanner onScan={handleScan} />
                <Button variant="ghost" size="sm" className="mt-4" onClick={() => setScanning(false)}>
                  Enter the code instead
                </Button>
              </div>
            ) : (
              <>
                <div className="mt-7 w-full">
                  <CodeInput
                    value={code}
                    onChange={setCode}
                    onComplete={(complete) => {
                      if (ready) void join(complete);
                    }}
                    disabled={busy}
                    invalid={error?.code === 'INVALID_CODE'}
                    autoFocus
                  />
                </div>

                <div className="mt-6 flex flex-col items-center gap-3">
                  <Button
                    size="lg"
                    className="w-full sm:w-56"
                    loading={busy}
                    disabled={code.length !== PAIRING_CODE_LENGTH || !ready}
                    onClick={() => void join(code)}
                  >
                    Connect
                  </Button>
                  <Button variant="ghost" size="sm" className="gap-2" onClick={() => setScanning(true)}>
                    <Camera aria-hidden="true" />
                    Scan the QR code instead
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="self-start rounded-lg p-2 -ml-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      aria-label="Back to pairing options"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
    </button>
  );
}

interface ChoiceCardProps {
  icon: React.ReactNode;
  title: string;
  body: string;
  onClick: () => void;
  disabled?: boolean;
}

function ChoiceCard({ icon, title, body, onClick, disabled }: ChoiceCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'group flex flex-col items-start gap-3 rounded-2xl border border-[var(--border)] p-5 text-left',
        'transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--primary)]/40 hover:bg-accent/50',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]',
        'disabled:pointer-events-none disabled:opacity-50',
      )}
    >
      <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary transition-colors group-hover:bg-primary/15">
        {icon}
      </span>
      <span>
        <span className="block text-sm font-semibold">{title}</span>
        <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{body}</span>
      </span>
    </button>
  );
}

/** Shown on the paired screen while the transfer surface is still mounting. */
export function PairedHint() {
  return (
    <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
      <Smartphone className="size-3.5" aria-hidden="true" />
      Keep both tabs open while transferring.
    </p>
  );
}
