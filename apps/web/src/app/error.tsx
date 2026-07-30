'use client';

import * as React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * Route-level error boundary.
 *
 * Deliberately does not print the raw error: a stack trace tells a user
 * nothing and can leak internals. The digest is shown so a support
 * conversation has something to correlate against the server logs.
 */
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error('Route error:', error);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[60dvh] w-full max-w-md flex-col items-center justify-center px-4 text-center">
      <span className="grid size-14 place-items-center rounded-2xl bg-destructive/12 text-destructive">
        <AlertTriangle className="size-6" aria-hidden="true" />
      </span>

      <h1 className="mt-5 text-balance text-2xl font-semibold tracking-tight">
        Something went wrong
      </h1>
      <p className="mt-2 text-pretty text-sm text-muted-foreground">
        This page failed to load. Your files were never uploaded anywhere, so nothing has been lost.
      </p>

      <Button className="mt-6 gap-2" onClick={reset}>
        <RotateCcw aria-hidden="true" />
        Try again
      </Button>

      {error.digest && (
        <p className="mt-4 font-mono text-xs text-muted-foreground">Reference: {error.digest}</p>
      )}
    </div>
  );
}
