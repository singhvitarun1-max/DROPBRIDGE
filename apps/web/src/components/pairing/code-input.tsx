'use client';

import * as React from 'react';
import { PAIRING_CODE_LENGTH } from '@dropbridge/protocol';
import { cn } from '@/lib/utils';

interface CodeInputProps {
  value: string;
  onChange: (value: string) => void;
  /** Fired once all six digits are present. */
  onComplete?: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
  className?: string;
}

/**
 * Six single-character boxes that behave like one field.
 *
 * The fiddly parts, all of which are load-bearing on a phone:
 *  - `inputMode="numeric"` brings up the digit pad without a `type=number`
 *    spinner or its scroll-to-change behaviour.
 *  - `autoComplete="one-time-code"` lets iOS and Android offer the code from a
 *    message, which is the fastest possible path.
 *  - Paste is intercepted on any box and distributed across all six.
 *  - Backspace in an empty box steps back, which is what every OTP field does
 *    and what people's fingers already expect.
 */
export function CodeInput({
  value,
  onChange,
  onComplete,
  disabled = false,
  invalid = false,
  autoFocus = false,
  className,
}: CodeInputProps) {
  const refs = React.useRef<Array<HTMLInputElement | null>>([]);
  const completedFor = React.useRef<string | null>(null);

  const digits = React.useMemo(
    () => Array.from({ length: PAIRING_CODE_LENGTH }, (_, i) => value[i] ?? ''),
    [value],
  );

  React.useEffect(() => {
    if (value.length === PAIRING_CODE_LENGTH && completedFor.current !== value) {
      completedFor.current = value;
      onComplete?.(value);
    }
    if (value.length < PAIRING_CODE_LENGTH) completedFor.current = null;
  }, [value, onComplete]);

  const focusBox = (index: number) => {
    const target = refs.current[Math.max(0, Math.min(PAIRING_CODE_LENGTH - 1, index))];
    target?.focus();
    target?.select();
  };

  const setDigit = (index: number, digit: string) => {
    const next = value.padEnd(PAIRING_CODE_LENGTH, ' ').split('');
    next[index] = digit;
    onChange(next.join('').replace(/\s/g, '').slice(0, PAIRING_CODE_LENGTH));
  };

  const handleChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      setDigit(index, '');
      return;
    }

    // Autofill and fast typing can deliver several digits into one box.
    if (cleaned.length > 1) {
      const merged = (value.slice(0, index) + cleaned).slice(0, PAIRING_CODE_LENGTH);
      onChange(merged);
      focusBox(merged.length);
      return;
    }

    setDigit(index, cleaned);
    if (index < PAIRING_CODE_LENGTH - 1) focusBox(index + 1);
  };

  const handleKeyDown = (index: number, event: React.KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case 'Backspace': {
        if (digits[index]) return;
        event.preventDefault();
        setDigit(index - 1, '');
        focusBox(index - 1);
        break;
      }
      case 'ArrowLeft':
        event.preventDefault();
        focusBox(index - 1);
        break;
      case 'ArrowRight':
        event.preventDefault();
        focusBox(index + 1);
        break;
      case 'Home':
        event.preventDefault();
        focusBox(0);
        break;
      case 'End':
        event.preventDefault();
        focusBox(PAIRING_CODE_LENGTH - 1);
        break;
      default:
        break;
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    // Tolerates "482 913", "482-913" and a full URL with ?code=482913.
    const text = event.clipboardData.getData('text');
    const fromUrl = /(?:code=)(\d{6})/.exec(text)?.[1];
    const pasted = (fromUrl ?? text).replace(/\D/g, '').slice(0, PAIRING_CODE_LENGTH);
    if (!pasted) return;

    onChange(pasted);
    focusBox(pasted.length);
  };

  return (
    <div
      className={cn('flex items-center justify-center gap-1.5 sm:gap-2', className)}
      role="group"
      aria-label="Enter the six-digit pairing code"
    >
      {digits.map((digit, index) => (
        <React.Fragment key={index}>
          {index === 3 && <span className="w-2 sm:w-3" aria-hidden="true" />}
          <input
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            maxLength={1}
            value={digit}
            disabled={disabled}
            autoFocus={autoFocus && index === 0}
            aria-label={`Digit ${index + 1} of ${PAIRING_CODE_LENGTH}`}
            aria-invalid={invalid || undefined}
            onChange={(e) => handleChange(index, e.target.value)}
            onKeyDown={(e) => handleKeyDown(index, e)}
            onPaste={handlePaste}
            onFocus={(e) => e.target.select()}
            className={cn(
              'size-13 rounded-xl border text-center sm:size-16 sm:rounded-2xl',
              'bg-[var(--card)]/60 text-2xl font-semibold tabular sm:text-3xl',
              'transition-[border-color,box-shadow,background-color] duration-200',
              'focus:outline-none focus:ring-4',
              invalid
                ? 'border-destructive focus:border-destructive focus:ring-destructive/20'
                : 'border-[var(--input)] focus:border-[var(--ring)] focus:ring-[var(--ring)]/15',
              'disabled:cursor-not-allowed disabled:opacity-50',
            )}
          />
        </React.Fragment>
      ))}
    </div>
  );
}
