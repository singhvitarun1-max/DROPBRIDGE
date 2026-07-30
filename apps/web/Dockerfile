# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# DropBridge web client
#
# For Vercel this file is unnecessary — it exists so the whole stack can be
# self-hosted with `docker compose up`. Build context is the repo root.
#
# NEXT_PUBLIC_* values are inlined at BUILD time, not read at runtime, so they
# have to be passed as build args. Changing one means rebuilding the image.
# ---------------------------------------------------------------------------

FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /app

# --- Dependencies -----------------------------------------------------------
FROM base AS deps

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/protocol/package.json ./packages/protocol/
COPY packages/tsconfig/package.json ./packages/tsconfig/
COPY apps/web/package.json ./apps/web/

RUN pnpm install --frozen-lockfile --filter @dropbridge/web...

# --- Build ------------------------------------------------------------------
FROM deps AS build

ARG NEXT_PUBLIC_SIGNAL_URL=http://localhost:4000
ARG NEXT_PUBLIC_STUN_URLS
ARG NEXT_PUBLIC_TURN_URL
ARG NEXT_PUBLIC_TURN_USERNAME
ARG NEXT_PUBLIC_TURN_CREDENTIAL
ARG NEXT_PUBLIC_ENABLE_RELAY_FALLBACK=true
ARG NEXT_PUBLIC_APP_URL

ENV NEXT_PUBLIC_SIGNAL_URL=$NEXT_PUBLIC_SIGNAL_URL \
    NEXT_PUBLIC_STUN_URLS=$NEXT_PUBLIC_STUN_URLS \
    NEXT_PUBLIC_TURN_URL=$NEXT_PUBLIC_TURN_URL \
    NEXT_PUBLIC_TURN_USERNAME=$NEXT_PUBLIC_TURN_USERNAME \
    NEXT_PUBLIC_TURN_CREDENTIAL=$NEXT_PUBLIC_TURN_CREDENTIAL \
    NEXT_PUBLIC_ENABLE_RELAY_FALLBACK=$NEXT_PUBLIC_ENABLE_RELAY_FALLBACK \
    NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL \
    NEXT_TELEMETRY_DISABLED=1 \
    # Switches on `output: 'standalone'`. Off by default because generating it
    # needs symlinks, which Windows dev machines refuse without elevation.
    BUILD_STANDALONE=true

COPY packages ./packages
COPY apps/web ./apps/web

RUN pnpm --filter @dropbridge/protocol build \
 && pnpm --filter @dropbridge/web build

# --- Runtime ----------------------------------------------------------------
FROM node:22-alpine AS runtime

ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

RUN addgroup -g 1001 -S nodejs && adduser -S nextjs -u 1001 -G nodejs

# `output: 'standalone'` bundles only the traced dependencies, which is why the
# runtime image does not need node_modules copied wholesale.
COPY --from=build --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=nextjs:nodejs /app/apps/web/public ./apps/web/public

USER nextjs
EXPOSE 3000
ENV PORT=3000 HOSTNAME=0.0.0.0

CMD ["node", "apps/web/server.js"]
