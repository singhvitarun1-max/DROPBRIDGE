'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import { Check, Copy, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface CodeDisplayProps {
  code: string;
  onRegenerate?: () => void;
  expiresAt?: number;
  className?: string;
}

/**
 * The six-digit pairing code, sized to be read across a desk.
 *
 * Digits render individually so each can animate in and so the 3+3 grouping is
 * structural rather than a space inside a string — a screen reader gets the
 * digits announced one at a time from the aria-label instead of "four hundred
 * eighty-two thousand".
 */
export function CodeDisplay({ code, onRegenerate, expiresAt, className }: CodeDisplayProps) {
  const [copied, setCopied] = React.useState(false);
  const [remaining, setRemaining] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (!expiresAt) {
      setRemaining(null);
      return;
    }

    const tick = () => setRemaining(Math.max(0, Math.round((expiresAt - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);

  const copy = React.useCallback(async () => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      // Clipboard API needs a secure context; fall back to the legacy path so
      // the button still works when the app is served over plain http on a LAN.
      const field = document.createElement('textarea');
      field.value = code;
      field.setAttribute('readonly', '');
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.appendChild(field);
      field.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(field);
      }
    }

    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [code]);

  const digits = code.padEnd(6, '•').split('');

  return (
    <div className={cn('flex flex-col items-center gap-4', className)}>
      <div
        className="flex items-center gap-1.5 sm:gap-2"
        role="group"
        aria-label={`Pairing code: ${code.split('').join(' ')}`}
      >
        {digits.map((digit, index) => (
          <React.Fragment key={index}>
            {index === 3 && <span className="w-2 sm:w-3" aria-hidden="true" />}
            <motion.span
              initial={{ opacity: 0, y: 8, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ delay: index * 0.05, type: 'spring', stiffness: 400, damping: 26 }}
              className={cn(
                'glass grid size-13 place-items-center rounded-xl sm:size-16 sm:rounded-2xl',
                'text-2xl font-semibold tabular tracking-tight sm:text-3xl',
              )}
              aria-hidden="true"
            >
              {digit}
            </motion.span>
          </React.Fragment>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <Button variant="glass" size="sm" onClick={copy} className="gap-2">
          {copied ? (
            <>
              <Check className="text-[var(--success)]" aria-hidden="true" />
              Copied
            </>
          ) : (
            <>
              <Copy aria-hidden="true" />
              Copy code
            </>
          )}
        </Button>

        {onRegenerate && (
          <Button variant="ghost" size="sm" onClick={onRegenerate} className="gap-2">
            <RefreshCw aria-hidden="true" />
            New code
          </Button>
        )}
      </div>

      {/* Announced politely so the countdown does not chatter over a reader. */}
      <p className="h-4 text-xs text-muted-foreground" aria-live="polite">
        {remaining !== null &&
          remaining > 0 &&
          `Expires in ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`}
        {remaining === 0 && 'This code has expired'}
      </p>

      <span className="sr-only" role="status">
        {copied ? 'Pairing code copied to clipboard' : ''}
      </span>
    </div>
  );
}
