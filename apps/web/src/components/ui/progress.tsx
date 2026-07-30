'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

export interface ProgressProps extends React.HTMLAttributes<HTMLDivElement> {
  /** 0–1. Values outside the range are clamped. */
  value: number;
  indeterminate?: boolean;
  label?: string;
}

/**
 * Linear progress bar.
 *
 * Hand-rolled rather than Radix Progress because the transferring state needs a
 * shimmer overlay on the filled portion, and because this renders on every
 * progress tick — one div with a transform is markedly cheaper than the
 * primitive's wrapper tree.
 */
const Progress = React.forwardRef<HTMLDivElement, ProgressProps>(
  ({ className, value, indeterminate = false, label, ...props }, ref) => {
    const pct = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0)) * 100;

    return (
      <div
        ref={ref}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={indeterminate ? undefined : Math.round(pct)}
        aria-label={label}
        className={cn(
          'relative h-2 w-full overflow-hidden rounded-full bg-[var(--muted)]',
          className,
        )}
        {...props}
      >
        <div
          className={cn(
            'h-full rounded-full gradient-primary',
            'transition-[width] duration-300 ease-out',
            indeterminate && 'w-1/3 animate-[shimmer_1.4s_ease-in-out_infinite]',
          )}
          style={indeterminate ? undefined : { width: `${pct}%` }}
        >
          {!indeterminate && pct > 0 && pct < 100 && (
            <div
              className="h-full w-full animate-shimmer rounded-full opacity-60"
              style={{
                backgroundImage:
                  'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.55) 50%, transparent 100%)',
                backgroundSize: '200% 100%',
              }}
            />
          )}
        </div>
      </div>
    );
  },
);
Progress.displayName = 'Progress';

export interface ProgressRingProps {
  /** 0–1. */
  value: number;
  size?: number;
  strokeWidth?: number;
  className?: string;
  children?: React.ReactNode;
  label?: string;
}

/** Circular variant used on the transfer card and the connection indicator. */
function ProgressRing({
  value,
  size = 64,
  strokeWidth = 5,
  className,
  children,
  label,
}: ProgressRingProps) {
  const pct = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  return (
    <div
      className={cn('relative grid place-items-center', className)}
      style={{ width: size, height: size }}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct * 100)}
      aria-label={label}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <defs>
          <linearGradient id="db-ring-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--aurora-1)" />
            <stop offset="100%" stopColor="var(--primary)" />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--muted)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="url(#db-ring-gradient)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - pct)}
          className="transition-[stroke-dashoffset] duration-300 ease-out"
        />
      </svg>
      {children && <div className="absolute inset-0 grid place-items-center">{children}</div>}
    </div>
  );
}

export { Progress, ProgressRing };
