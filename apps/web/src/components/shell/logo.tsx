import { cn } from '@/lib/utils';

/**
 * Two rounded nodes joined by an arc — a bridge between two devices.
 * Inline SVG so it inherits the theme gradient and costs no extra request.
 */
export function Logo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn('shrink-0', className)}
      role="img"
      aria-label="DropBridge"
    >
      <defs>
        <linearGradient id="db-logo-bg" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--aurora-1)" />
          <stop offset="1" stopColor="var(--primary)" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#db-logo-bg)" />
      <path
        d="M9 20.5c0-4.5 3.1-7.5 7-7.5s7 3 7 7.5"
        stroke="white"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <circle cx="9" cy="21.5" r="2.6" fill="white" />
      <circle cx="23" cy="21.5" r="2.6" fill="white" />
      <path
        d="M16 6.5v5.2m0 0 2.1-2.1M16 11.7l-2.1-2.1"
        stroke="white"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
