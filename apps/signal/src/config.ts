import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import { z } from 'zod';
import { DEFAULT_ROOM_TTL_MS } from '@dropbridge/protocol';

/**
 * Load .env files explicitly rather than relying on `dotenv/config`.
 *
 * `dotenv/config` reads from `process.cwd()`, which is wrong here: turbo and
 * `pnpm --filter` both run this package with the cwd set to apps/signal, so a
 * .env at the repo root is silently ignored. That failure is invisible —
 * every value just falls back to its default — and the way it surfaces is
 * CORS quietly rejecting the browser, which looks like a networking problem
 * rather than a configuration one.
 *
 * Files are loaded root-first so a package-local .env can override it, and
 * neither overwrites a variable already set in the real environment (which is
 * how hosting platforms inject configuration).
 */
function loadEnvFiles(): void {
  const here = dirname(fileURLToPath(import.meta.url));
  // src/ during dev via tsx, dist/ once compiled — both are two levels below
  // the package root, which is two below the workspace root.
  const packageRoot = resolve(here, '..');
  const workspaceRoot = resolve(packageRoot, '..', '..');

  for (const candidate of [join(workspaceRoot, '.env'), join(packageRoot, '.env')]) {
    if (existsSync(candidate)) loadEnv({ path: candidate, override: false });
  }
}

loadEnvFiles();

/**
 * Environment is validated once at boot and never read from `process.env`
 * again. A misconfigured deploy fails loudly at startup instead of producing
 * confusing runtime behaviour under load.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).max(65535).default(4000),
  HOST: z.string().default('0.0.0.0'),

  /**
   * Comma-separated allowed origins, or `*` for any.
   * Defaults cover the local Next.js dev server.
   */
  CORS_ORIGIN: z.string().default('http://localhost:3000,http://127.0.0.1:3000'),

  /** How long an unpaired room survives before it is swept. */
  ROOM_TTL_MS: z.coerce.number().int().positive().default(DEFAULT_ROOM_TTL_MS),

  /** How long a half-empty (previously paired) room waits for a reconnect. */
  ROOM_GRACE_MS: z.coerce.number().int().positive().default(60_000),

  SWEEP_INTERVAL_MS: z.coerce.number().int().positive().default(15_000),

  /** Join attempts allowed per IP inside the window. Blunts code brute-forcing. */
  JOIN_RATE_LIMIT: z.coerce.number().int().positive().default(20),
  JOIN_RATE_WINDOW_MS: z.coerce.number().int().positive().default(60_000),

  /** Last-resort byte relay. Disable to enforce a strict P2P-only deployment. */
  ENABLE_RELAY: z
    .string()
    .default('true')
    .transform((v) => v !== 'false' && v !== '0'),

  /** Optional per-room relay budget in bytes. 0 disables the cap. */
  RELAY_MAX_BYTES_PER_ROOM: z.coerce.number().int().min(0).default(0),

  /** Largest single Socket.IO message. Must exceed the negotiated chunk size. */
  MAX_MESSAGE_BYTES: z.coerce.number().int().positive().default(1024 * 1024),

  /**
   * Enable only when the server genuinely sits behind a proxy you control.
   * Trusting X-Forwarded-For otherwise lets any client forge its own IP and
   * walk straight past the join rate limiter.
   */
  TRUST_PROXY: z
    .string()
    .default('false')
    .transform((v) => v === 'true' || v === '1'),

  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
});

export type Config = z.infer<typeof envSchema> & { corsOrigins: string[] | true };

function build(): Config {
  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }

  const raw = parsed.data;
  const corsOrigins =
    raw.CORS_ORIGIN.trim() === '*'
      ? true
      : raw.CORS_ORIGIN.split(',')
          .map((o) => o.trim())
          .filter(Boolean);

  return { ...raw, corsOrigins };
}

export const config: Config = build();
