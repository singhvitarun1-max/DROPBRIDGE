'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

interface QrCodeProps {
  value: string;
  size?: number;
  className?: string;
}

/**
 * Renders a QR code as inline SVG.
 *
 * The `qrcode` library is imported dynamically: it is ~50 KB and only the
 * device that *creates* a room ever needs it, so it must not sit in the initial
 * bundle a phone downloads over mobile data.
 *
 * SVG rather than canvas so it stays sharp on any DPI and inherits colours from
 * the theme, and error-correction level M so it still scans with the logo badge
 * sitting over the middle.
 */
export function QrCode({ value, size = 200, className }: QrCodeProps) {
  const [markup, setMarkup] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const QRCode = (await import('qrcode')).default;
        const svg = await QRCode.toString(value, {
          type: 'svg',
          errorCorrectionLevel: 'M',
          margin: 1,
          width: size,
          color: { dark: '#000000ff', light: '#00000000' },
        });
        if (!cancelled) setMarkup(svg);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [value, size]);

  if (failed) {
    return (
      <div
        className={cn('grid place-items-center rounded-2xl bg-white p-4 text-center', className)}
        style={{ width: size, height: size }}
      >
        <p className="text-xs text-slate-500">QR unavailable — use the code instead</p>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'relative grid place-items-center rounded-2xl bg-white p-3 shadow-lg',
        'transition-opacity duration-300',
        markup ? 'opacity-100' : 'opacity-0',
        className,
      )}
      style={{ width: size + 24, height: size + 24 }}
    >
      {markup && (
        <div
          // The markup is generated locally from a URL we built ourselves, so
          // there is no untrusted input in this string.
          dangerouslySetInnerHTML={{ __html: markup }}
          className="[&>svg]:size-full [&>svg]:text-black"
          style={{ width: size, height: size }}
          role="img"
          aria-label="QR code for pairing. Scan it with the other device."
        />
      )}
    </div>
  );
}
