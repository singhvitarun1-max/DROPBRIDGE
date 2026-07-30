import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ThemeProvider } from '@/components/providers/theme-provider';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AuroraBackground } from '@/components/shell/aurora-background';
import { Header } from '@/components/shell/header';
import { SettingsProvider } from '@/contexts/settings-context';

export const metadata: Metadata = {
  title: {
    default: 'DropBridge — Transfer files instantly between your devices',
    template: '%s · DropBridge',
  },
  description:
    'Send files between your phone, laptop and tablet straight from the browser. No cables, no login, no limits. Peer-to-peer and encrypted.',
  applicationName: 'DropBridge',
  keywords: ['file transfer', 'p2p', 'webrtc', 'airdrop alternative', 'share files', 'no login'],
  openGraph: {
    title: 'DropBridge — Transfer files instantly between your devices',
    description: 'No cables. No login. No limits.',
    type: 'website',
  },
  robots: { index: true, follow: true },
  formatDetection: { telephone: false },
  manifest: '/manifest.webmanifest',
  // iOS ignores the manifest entirely and looks for these instead, which is
  // what makes "Add to Home Screen" produce a real icon on an iPhone.
  appleWebApp: {
    capable: true,
    title: 'DropBridge',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/apple-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Zoom is left enabled deliberately — pinch-to-zoom is an accessibility
  // feature, and locking it would fail WCAG 1.4.4.
  maximumScale: 5,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fbfbfd' },
    { media: '(prefers-color-scheme: dark)', color: '#0d0e15' },
  ],
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-dvh antialiased">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <SettingsProvider>
            <TooltipProvider delayDuration={300}>
              <ToastProvider>
                <a
                  href="#main"
                  className="sr-only-focusable absolute left-4 top-4 z-[200] rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
                >
                  Skip to content
                </a>

                <AuroraBackground />
                <Header />

                <main id="main" className="relative">
                  {children}
                </main>
              </ToastProvider>
            </TooltipProvider>
          </SettingsProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
