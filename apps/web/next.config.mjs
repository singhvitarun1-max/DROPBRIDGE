import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// `fileURLToPath`, not `new URL(...).pathname`: on Windows the latter yields
// "/C:/Users/..." with a leading slash, which is not a valid path — file
// tracing then silently writes nothing and the standalone build comes out
// empty.
const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  // The protocol package ships TypeScript-authored ESM from the workspace;
  // Next has to run it through its own pipeline rather than treat it as a
  // prebuilt node_module.
  transpilePackages: ['@dropbridge/protocol'],

  poweredByHeader: false,

  /*
   * Standalone output is only needed to build the Docker image.
   *
   * It is opt-in rather than always-on because producing it requires creating
   * symlinks, which Windows refuses without Developer Mode or elevation — so
   * leaving it enabled breaks `pnpm build` on a perfectly ordinary Windows dev
   * machine. Vercel does not use it either. The Dockerfile, which builds on
   * Linux, sets BUILD_STANDALONE=true.
   */
  ...(process.env.BUILD_STANDALONE === 'true'
    ? {
        output: 'standalone',
        // The workspace root, so tracing reaches packages/protocol.
        outputFileTracingRoot: workspaceRoot,
      }
    : {}),

  experimental: {
    optimizePackageImports: ['lucide-react', 'framer-motion'],
  },

  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            // The camera is needed for QR scanning; nothing else is.
            key: 'Permissions-Policy',
            value: 'camera=(self), microphone=(), geolocation=(), payment=()',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
