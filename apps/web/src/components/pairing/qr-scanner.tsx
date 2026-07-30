'use client';

import * as React from 'react';
import { CameraOff, Loader2, SwitchCamera } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface QrScannerProps {
  /** Fires once per successful decode; the scanner stops itself afterwards. */
  onScan: (value: string) => void;
  onError?: (message: string) => void;
  className?: string;
}

type ScannerState = 'starting' | 'scanning' | 'denied' | 'unsupported' | 'error';

/** Chromium ships a native detector; everything else falls back to jsQR in JS. */
interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<Array<{ rawValue: string }>>;
}

const SCAN_INTERVAL_MS = 180;

export function QrScanner({ onScan, onError, className }: QrScannerProps) {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const rafRef = React.useRef<number | null>(null);
  const doneRef = React.useRef(false);

  const [state, setState] = React.useState<ScannerState>('starting');
  const [facingMode, setFacingMode] = React.useState<'environment' | 'user'>('environment');
  const [message, setMessage] = React.useState('');

  // Held in a ref so the scan loop never has to be torn down and rebuilt just
  // because the parent re-rendered with a new closure.
  const onScanRef = React.useRef(onScan);
  const onErrorRef = React.useRef(onError);
  React.useEffect(() => {
    onScanRef.current = onScan;
    onErrorRef.current = onError;
  }, [onScan, onError]);

  const stop = React.useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  React.useEffect(() => {
    doneRef.current = false;
    let cancelled = false;

    const fail = (next: ScannerState, text: string) => {
      if (cancelled) return;
      setState(next);
      setMessage(text);
      onErrorRef.current?.(text);
    };

    void (async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        // getUserMedia is unavailable on plain http outside localhost, which is
        // exactly how a LAN deployment is often reached.
        fail(
          'unsupported',
          window.isSecureContext
            ? 'This browser cannot access the camera.'
            : 'Camera access needs HTTPS. Enter the code manually instead.',
        );
        return;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch (error) {
        const name = error instanceof DOMException ? error.name : '';
        if (name === 'NotAllowedError' || name === 'SecurityError') {
          fail('denied', 'Camera permission was declined. Enter the code manually instead.');
        } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
          fail('error', 'No camera found on this device.');
        } else {
          fail('error', 'Could not start the camera.');
        }
        return;
      }

      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) return;

      video.srcObject = stream;
      video.setAttribute('playsinline', 'true');
      try {
        await video.play();
      } catch {
        fail('error', 'Could not start the camera preview.');
        return;
      }

      if (cancelled) return;
      setState('scanning');

      const detector = await createDetector();

      const scan = async () => {
        if (cancelled || doneRef.current) return;

        const result = await readFrame(video, canvasRef, detector);
        if (result && !doneRef.current) {
          doneRef.current = true;
          stop();
          onScanRef.current(result);
          return;
        }

        // Throttled rather than every frame: decoding at 60 fps burns battery
        // and gains nothing — a person holds a phone still for far longer.
        rafRef.current = requestAnimationFrame(() => {
          setTimeout(() => void scan(), SCAN_INTERVAL_MS);
        });
      };

      void scan();
    })();

    return () => {
      cancelled = true;
      stop();
    };
  }, [facingMode, stop]);

  if (state === 'denied' || state === 'unsupported' || state === 'error') {
    return (
      <div
        className={cn(
          'glass flex aspect-square w-full max-w-xs flex-col items-center justify-center gap-3 rounded-2xl p-6 text-center',
          className,
        )}
      >
        <CameraOff className="size-8 text-muted-foreground" aria-hidden="true" />
        <p className="text-sm text-pretty text-muted-foreground">{message}</p>
      </div>
    );
  }

  return (
    <div className={cn('relative aspect-square w-full max-w-xs', className)}>
      <div className="relative size-full overflow-hidden rounded-2xl bg-black">
        <video
          ref={videoRef}
          className="size-full object-cover"
          muted
          playsInline
          aria-label="Camera preview for QR scanning"
        />

        {state === 'starting' && (
          <div className="absolute inset-0 grid place-items-center bg-black/60">
            <Loader2 className="size-6 animate-spin text-white" aria-hidden="true" />
          </div>
        )}

        {/* Reticle. Decorative — the instructions below carry the meaning. */}
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <div className="absolute inset-[18%] rounded-2xl border-2 border-white/70">
            <span className="absolute -left-0.5 -top-0.5 size-6 rounded-tl-2xl border-l-4 border-t-4 border-white" />
            <span className="absolute -right-0.5 -top-0.5 size-6 rounded-tr-2xl border-r-4 border-t-4 border-white" />
            <span className="absolute -bottom-0.5 -left-0.5 size-6 rounded-bl-2xl border-b-4 border-l-4 border-white" />
            <span className="absolute -bottom-0.5 -right-0.5 size-6 rounded-br-2xl border-b-4 border-r-4 border-white" />
          </div>
        </div>

        <Button
          type="button"
          variant="glass"
          size="icon-sm"
          className="absolute bottom-3 right-3"
          onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
          aria-label="Switch camera"
        >
          <SwitchCamera aria-hidden="true" />
        </Button>
      </div>

      <p className="mt-3 text-center text-xs text-muted-foreground" role="status">
        {state === 'scanning' ? 'Point the camera at the QR code' : 'Starting camera…'}
      </p>
    </div>
  );
}

async function createDetector(): Promise<BarcodeDetectorLike | null> {
  const globalWithDetector = globalThis as unknown as {
    BarcodeDetector?: {
      new (options: { formats: string[] }): BarcodeDetectorLike;
      getSupportedFormats?: () => Promise<string[]>;
    };
  };

  const Ctor = globalWithDetector.BarcodeDetector;
  if (!Ctor) return null;

  try {
    // Presence of the constructor does not guarantee QR support — some Android
    // builds expose it with a formats list that omits qr_code entirely.
    const formats = (await Ctor.getSupportedFormats?.()) ?? ['qr_code'];
    if (!formats.includes('qr_code')) return null;
    return new Ctor({ formats: ['qr_code'] });
  } catch {
    return null;
  }
}

async function readFrame(
  video: HTMLVideoElement,
  canvasRef: React.MutableRefObject<HTMLCanvasElement | null>,
  detector: BarcodeDetectorLike | null,
): Promise<string | null> {
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return null;

  if (detector) {
    try {
      const codes = await detector.detect(video);
      return codes[0]?.rawValue ?? null;
    } catch {
      // Fall through to jsQR — a transient detector failure should not end scanning.
    }
  }

  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return null;

  let canvas = canvasRef.current;
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvasRef.current = canvas;
  }
  canvas.width = width;
  canvas.height = height;

  // `willReadFrequently` keeps the canvas on the CPU path; without it every
  // getImageData forces a GPU readback and the loop stutters badly.
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;

  context.drawImage(video, 0, 0, width, height);
  const image = context.getImageData(0, 0, width, height);

  const jsQR = (await import('jsqr')).default;
  const result = jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
  return result?.data ?? null;
}
