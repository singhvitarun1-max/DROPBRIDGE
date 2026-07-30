import type { MetadataRoute } from 'next';

/**
 * Web app manifest.
 *
 * This is what turns "Add to Home Screen" into a real app icon that opens
 * without browser chrome, instead of a bookmark. It matters more here than in
 * most apps: the whole flow is "pick up your phone, tap the icon, scan" — and
 * two extra taps through a browser's bookmark list undermines that.
 *
 * Generated as a route rather than a static file so the icons stay in sync
 * with the ones the app actually ships.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'DropBridge — Instant file transfer',
    short_name: 'DropBridge',
    description:
      'Send files between your devices straight from the browser. No cables, no login, no limits.',
    start_url: '/share',
    // Opening straight into the transfer screen: nobody adds this to their home
    // screen to read the marketing page.
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0d0e15',
    theme_color: '#0d0e15',
    categories: ['utilities', 'productivity'],
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        // `maskable` lets Android crop to the launcher's shape without clipping
        // the logo — the padded variant exists purely for that.
        src: '/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
    ],
    shortcuts: [
      {
        name: 'Send a file',
        short_name: 'Send',
        url: '/share',
      },
      {
        name: 'Transfer history',
        short_name: 'History',
        url: '/history',
      },
    ],
  };
}
