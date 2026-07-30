import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Merge conditional class names, letting later Tailwind utilities win. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** Crypto-backed id for client-side objects (batches, queue entries, toasts). */
export function uid(prefix = ''): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return prefix ? `${prefix}_${random}` : random;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Trailing-edge throttle for high-frequency UI updates.
 *
 * Chunk callbacks fire thousands of times a second on a fast link; pushing each
 * one into React state would spend more time rendering than transferring.
 */
export function throttle<A extends unknown[]>(
  fn: (...args: A) => void,
  waitMs: number,
): ((...args: A) => void) & { flush: () => void; cancel: () => void } {
  let lastCall = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: A | null = null;

  const invoke = (args: A) => {
    lastCall = Date.now();
    pending = null;
    fn(...args);
  };

  const throttled = (...args: A): void => {
    const now = Date.now();
    const elapsed = now - lastCall;

    if (elapsed >= waitMs) {
      invoke(args);
      return;
    }

    pending = args;
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      if (pending) invoke(pending);
    }, waitMs - elapsed);
  };

  throttled.flush = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (pending) invoke(pending);
  };

  throttled.cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    pending = null;
  };

  return throttled;
}

export function isBrowser(): boolean {
  return typeof window !== 'undefined';
}
