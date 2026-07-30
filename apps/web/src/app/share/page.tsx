import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ShareClient } from './share-client';

export const metadata: Metadata = {
  title: 'Share',
  description: 'Pair two devices and transfer files directly between them.',
};

export default function SharePage() {
  return (
    <Suspense fallback={<ShareSkeleton />}>
      <ShareClient />
    </Suspense>
  );
}

function ShareSkeleton() {
  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-24 pt-10 sm:px-6">
      <div className="mb-8 flex flex-col items-center gap-3">
        <div className="h-10 w-56 animate-pulse rounded-xl bg-muted" />
        <div className="h-4 w-72 animate-pulse rounded-lg bg-muted" />
      </div>
      <div className="glass mx-auto h-80 w-full max-w-xl animate-pulse rounded-3xl" />
    </div>
  );
}
