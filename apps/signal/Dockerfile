# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# DropBridge signalling server
#
# Multi-stage so the runtime image carries no toolchain, no source and no dev
# dependencies — it needs a Node runtime and compiled JS, nothing else.
# Build context is the repo root, because the server depends on the workspace
# package @dropbridge/protocol.
# ---------------------------------------------------------------------------

FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /app

# --- Dependencies -----------------------------------------------------------
FROM base AS deps

# Manifests only, so this layer is cached until a dependency actually changes.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/protocol/package.json ./packages/protocol/
COPY packages/tsconfig/package.json ./packages/tsconfig/
COPY apps/signal/package.json ./apps/signal/

RUN pnpm install --frozen-lockfile --filter @dropbridge/signal...

# --- Build ------------------------------------------------------------------
FROM deps AS build

COPY packages ./packages
COPY apps/signal ./apps/signal

RUN pnpm --filter @dropbridge/protocol build \
 && pnpm --filter @dropbridge/signal build

# Drop dev dependencies now that compilation is done.
RUN pnpm prune --prod

# --- Runtime ----------------------------------------------------------------
FROM node:22-alpine AS runtime

ENV NODE_ENV=production
WORKDIR /app

# Never run the process as root.
RUN addgroup -g 1001 -S nodejs && adduser -S dropbridge -u 1001 -G nodejs

COPY --from=build --chown=dropbridge:nodejs /app/node_modules ./node_modules
COPY --from=build --chown=dropbridge:nodejs /app/packages/protocol/dist ./packages/protocol/dist
COPY --from=build --chown=dropbridge:nodejs /app/packages/protocol/package.json ./packages/protocol/
COPY --from=build --chown=dropbridge:nodejs /app/apps/signal/dist ./apps/signal/dist
COPY --from=build --chown=dropbridge:nodejs /app/apps/signal/node_modules ./apps/signal/node_modules
COPY --from=build --chown=dropbridge:nodejs /app/apps/signal/package.json ./apps/signal/

USER dropbridge
EXPOSE 4000

# Hits the same endpoint the platform load balancer will use.
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "apps/signal/dist/server.js"]
