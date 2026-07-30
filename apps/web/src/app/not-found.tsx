import Link from 'next/link';
import { Compass } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[60dvh] w-full max-w-md flex-col items-center justify-center px-4 text-center">
      <span className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
        <Compass className="size-6" aria-hidden="true" />
      </span>

      <h1 className="mt-5 text-balance text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="mt-2 text-pretty text-sm text-muted-foreground">
        That link does not lead anywhere. Pairing codes expire quickly — if you followed one, ask
        the other device for a fresh code.
      </p>

      <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
        <Button asChild>
          <Link href="/share">Start sharing</Link>
        </Button>
        <Button asChild variant="glass">
          <Link href="/">Back home</Link>
        </Button>
      </div>
    </div>
  );
}
