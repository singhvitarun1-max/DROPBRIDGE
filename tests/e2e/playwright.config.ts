import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end config.
 *
 * Chromium only, and single-worker: each test drives two browser contexts that
 * negotiate a real WebRTC connection between them, and running several of those
 * in parallel against one signalling server makes failures hard to attribute.
 */
export default defineConfig({
  testDir: '.',
  fullyParallel: false,
  workers: 1,
  // One retry everywhere, not just CI. These tests negotiate a real WebRTC
  // connection between two contexts on one machine; ICE timing genuinely
  // varies under load, and a single retry separates that from a real
  // regression without hiding one (a true break fails both attempts).
  retries: 1,
  timeout: 90_000,
  expect: { timeout: 20_000 },
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],

  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'retain-on-failure',
    video: 'off',
  },

  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          args: [
            // Without this, Chromium's mDNS candidate obfuscation hides host
            // candidates and two local contexts cannot find each other.
            '--disable-features=WebRtcHideLocalIpsWithMdns',
            '--no-sandbox',
          ],
        },
      },
    },
  ],

  // Both servers, started fresh and torn down with the run.
  webServer: [
    {
      command: 'pnpm --filter @dropbridge/signal dev',
      url: 'http://127.0.0.1:4000/health',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      cwd: '../..',
    },
    {
      command: 'pnpm --filter @dropbridge/web dev',
      url: 'http://127.0.0.1:3000',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      cwd: '../..',
    },
  ],
});
