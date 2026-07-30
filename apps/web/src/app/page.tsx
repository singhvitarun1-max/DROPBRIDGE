import Link from 'next/link';
import { ArrowRight, Lock, UserX, Wifi } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Hero } from '@/components/landing/hero';
import { FeatureGrid } from '@/components/landing/feature-grid';
import { HowItWorks } from '@/components/landing/how-it-works';

/**
 * The landing page is a Server Component with no client JS beyond the small
 * animated islands it imports. Everything interactive lives under /share, which
 * keeps the first paint on a phone over mobile data genuinely fast.
 */
export default function LandingPage() {
  return (
    <>
      <Hero />

      <FeatureGrid
        features={[
          {
            icon: 'user-x',
            title: 'No account, ever',
            body: 'No sign-up, no email, no app install. Open the page on both devices and start moving files.',
          },
          {
            icon: 'shield-check',
            title: 'Peer to peer',
            body: 'Files travel directly between your devices over an encrypted WebRTC channel. Our server only introduces them.',
          },
          {
            icon: 'infinity',
            title: 'No size limit',
            body: 'Files stream in chunks straight to disk, so a 10 GB video is no harder than a screenshot.',
          },
          {
            icon: 'qr-code',
            title: 'Pair in one scan',
            body: 'Point your phone camera at the QR code, or type the six digits. Both take about three seconds.',
          },
          {
            icon: 'smartphone',
            title: 'Every device',
            body: 'Android, iPhone, Windows, macOS and Linux — anything with a modern browser is already supported.',
          },
          {
            icon: 'gauge',
            title: 'Local-network fast',
            body: 'On the same Wi-Fi your files never leave the building, and transfer at the speed of the network itself.',
          },
        ]}
      />

      <HowItWorks />

      {/* Closing CTA */}
      <section className="mx-auto max-w-6xl px-4 pb-28 sm:px-6">
        <div className="gradient-border glass relative overflow-hidden rounded-3xl px-6 py-16 text-center sm:px-12">
          <div className="mx-auto max-w-2xl">
            <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
              Your files, between your devices.
              <br />
              <span className="gradient-text">Nowhere else.</span>
            </h2>
            <p className="mt-4 text-pretty text-base text-muted-foreground">
              Nothing is uploaded, stored or logged. When you close the tab, the connection is gone.
            </p>

            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button asChild size="xl" className="w-full sm:w-auto">
                <Link href="/share">
                  Start sharing
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild size="xl" variant="glass" className="w-full sm:w-auto">
                <Link href="/history">View history</Link>
              </Button>
            </div>

            <ul className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-xs text-muted-foreground">
              <li className="flex items-center gap-1.5">
                <Lock className="size-3.5" aria-hidden="true" />
                End-to-end via WebRTC
              </li>
              <li className="flex items-center gap-1.5">
                <Wifi className="size-3.5" aria-hidden="true" />
                Works on any network
              </li>
              <li className="flex items-center gap-1.5">
                <UserX className="size-3.5" aria-hidden="true" />
                Zero data retention
              </li>
            </ul>
          </div>
        </div>
      </section>

      <footer className="border-t border-[var(--border)] py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <p>DropBridge — open, private file transfer for every device.</p>
          <nav aria-label="Footer" className="flex items-center gap-5">
            <Link href="/share" className="transition-colors hover:text-foreground">
              Share
            </Link>
            <Link href="/history" className="transition-colors hover:text-foreground">
              History
            </Link>
            <Link href="/settings" className="transition-colors hover:text-foreground">
              Settings
            </Link>
          </nav>
        </div>
      </footer>
    </>
  );
}
