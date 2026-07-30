/**
 * Client-side configuration.
 *
 * Next inlines `process.env.NEXT_PUBLIC_*` at build time, so these must be
 * referenced as full static property accesses — destructuring `process.env`
 * or building the key dynamically silently yields undefined in the browser.
 */

const DEFAULT_STUN = [
  'stun:stun.l.google.com:19302',
  'stun:stun1.l.google.com:19302',
  'stun:global.stun.twilio.com:3478',
].join(',');

function list(value: string | undefined, fallback: string): string[] {
  return (value ?? fallback)
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export const env = {
  signalUrl: process.env.NEXT_PUBLIC_SIGNAL_URL ?? 'http://localhost:4000',

  stunUrls: list(process.env.NEXT_PUBLIC_STUN_URLS, DEFAULT_STUN),

  /**
   * A TURN server is what makes transfers work on symmetric-NAT and locked-down
   * mobile networks. None is configured by default because there is no free
   * public TURN worth depending on — see docs/deployment.md.
   */
  turnUrl: process.env.NEXT_PUBLIC_TURN_URL ?? '',
  turnUsername: process.env.NEXT_PUBLIC_TURN_USERNAME ?? '',
  turnCredential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL ?? '',

  /** Last-resort server relay. Set to 'false' for a strict P2P-only deployment. */
  relayFallbackEnabled: process.env.NEXT_PUBLIC_ENABLE_RELAY_FALLBACK !== 'false',

  appName: 'DropBridge',
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? '',
} as const;

/**
 * Builds the ICE server list.
 *
 * A user-supplied TURN URL from Settings takes precedence over the build-time
 * one, so someone can point the hosted app at their own TURN server without
 * redeploying anything.
 */
export function buildIceServers(override?: {
  url?: string;
  username?: string;
  credential?: string;
}): RTCIceServer[] {
  const servers: RTCIceServer[] = [{ urls: env.stunUrls }];

  const url = override?.url?.trim() || env.turnUrl;
  if (!url) return servers;

  const username = override?.url?.trim() ? override.username : env.turnUsername;
  const credential = override?.url?.trim() ? override.credential : env.turnCredential;

  servers.push({
    urls: url,
    ...(username ? { username } : {}),
    ...(credential ? { credential } : {}),
  });

  return servers;
}

export function hasTurnConfigured(override?: { url?: string }): boolean {
  return Boolean(override?.url?.trim() || env.turnUrl);
}
