# Deployment

Two things must be deployed: the **web client** (static-ish Next.js) and the **signalling
server** (a stateful WebSocket process). A **TURN server** is strongly recommended and, for
mobile networks, effectively required.

---

## 1. Signalling server

It is a long-lived WebSocket process, so it cannot go on a serverless platform. Railway,
Render, Fly.io or any Docker host all work.

### Railway / Render

| Setting | Value |
|---|---|
| Root directory | repository root |
| Build | `pnpm install --frozen-lockfile && pnpm --filter @dropbridge/signal build` |
| Start | `node apps/signal/dist/server.js` |
| Health check | `/health` |
| Port | from `$PORT` (read automatically) |

Environment:

```bash
NODE_ENV=production
CORS_ORIGIN=https://your-app.vercel.app     # exact origin, not "*"
TRUST_PROXY=true                            # correct behind Railway/Render's proxy
ENABLE_RELAY=true
LOG_LEVEL=info
```

> **`TRUST_PROXY` matters.** These platforms terminate TLS upstream, so without it every
> client appears to share one IP and the join rate limiter throttles everybody together.
> Equally, do **not** set it on a host reachable directly — a client could then forge
> `X-Forwarded-For` and bypass the limiter entirely.

### Docker

```bash
docker build -f apps/signal/Dockerfile -t dropbridge/signal .
docker run -p 4000:4000 --env-file .env dropbridge/signal
```

---

## 2. Web client

### Vercel

Import the repo and point the project at `apps/web`. [`apps/web/vercel.json`](../apps/web/vercel.json)
already carries the build/install commands and security headers.

Environment variables (**Production**, then redeploy — these are inlined at build time):

```bash
NEXT_PUBLIC_SIGNAL_URL=https://signal.your-domain.com
NEXT_PUBLIC_APP_URL=https://your-app.vercel.app
NEXT_PUBLIC_TURN_URL=turn:turn.your-domain.com:3478
NEXT_PUBLIC_TURN_USERNAME=dropbridge
NEXT_PUBLIC_TURN_CREDENTIAL=<secret>
NEXT_PUBLIC_ENABLE_RELAY_FALLBACK=true
```

> `NEXT_PUBLIC_*` values are compiled into the JavaScript bundle. Changing one in the
> dashboard does nothing until you redeploy — and anything placed in one is public. The TURN
> credential is visible to anyone who opens devtools; use short-lived credentials
> (see below) if that matters to you.

### Self-hosted

```bash
cp .env.example .env          # fill it in
docker compose up --build     # web :3000, signal :4000
```

---

## 3. TURN

**This is the single biggest factor in whether transfers actually work.** Without TURN,
symmetric NAT and many mobile carriers will simply fail to connect, and users fall through
to the server relay (or, if you disabled it, to an error).

### With docker-compose

```bash
# .env
TURN_REALM=your-domain.com
TURN_USER=dropbridge
TURN_PASSWORD=<long-random-secret>
TURN_EXTERNAL_IP=203.0.113.10      # the host's real public IP

docker compose --profile turn up -d
```

Open **3478/udp**, **3478/tcp** and **49160–49200/udp** on the firewall.

The compose service runs with `network_mode: host` — this is not optional. coturn allocates
a wide UDP range for relayed candidates, and Docker's userland proxy rewrites the source
addresses that ICE depends on.

It also ships explicit `--denied-peer-ip` rules for loopback and RFC1918 ranges. A TURN
server that will relay to private addresses can be used to probe your internal network from
the outside; do not remove them.

### Long-lived credentials are a liability

The static `--lt-cred-mech` user above is fine for a private instance. For anything public,
issue time-limited credentials instead: `username = <unix-expiry>:<user>`,
`credential = base64(hmac-sha1(secret, username))`, with coturn started using
`--use-auth-secret --static-auth-secret=<secret>`. Generate them from a small endpoint on
the signalling server so the shared secret never reaches the browser.

### Managed alternatives

Twilio Network Traversal, Cloudflare Calls, Metered, or Xirsys — all fine, and all remove
the operational burden.

---

## 4. HTTPS is not optional

Browsers require a secure context for:

- **`getUserMedia`** — no HTTPS, no QR scanning (code entry still works)
- **Service workers and notifications**
- **WebRTC** in several browsers

`localhost` is treated as secure, which is why local development works over plain HTTP.

### Local HTTPS

To test with a real phone on your LAN:

```bash
brew install mkcert && mkcert -install       # or: choco install mkcert
mkcert 192.168.1.20 localhost
npx local-ssl-proxy --source 3001 --target 3000 --cert 192.168.1.20.pem --key 192.168.1.20-key.pem
```

Then open `https://192.168.1.20:3001` on the phone.

---

## 5. Scaling

The signalling server keeps rooms in **process memory**. This is deliberate — it is what
makes "nothing is stored" true — but it has a direct consequence:

> **More than one replica requires sticky sessions.** Two devices routed to different
> instances will never find each other's room.

- Railway/Render: enable session affinity.
- Nginx: `ip_hash` or `hash $remote_addr consistent`.
- Kubernetes: `sessionAffinity: ClientIP`.

To scale horizontally without stickiness you would add the Socket.IO Redis adapter and move
the room registry into Redis. `RoomRegistry` is a single class with a narrow interface, so
this is a contained change — but it does mean room metadata (not files) leaves the process.

**Capacity.** Each room is two sockets and a few hundred bytes. A single small instance
handles thousands of concurrent pairings, because it is not in the data path — *unless* the
relay engages, at which point it is carrying file bytes. If you host publicly, set
`RELAY_MAX_BYTES_PER_ROOM` so you are not funding arbitrary bandwidth for strangers.

---

## 6. Pre-flight checklist

- [ ] `CORS_ORIGIN` is your exact web origin, not `*`
- [ ] `TRUST_PROXY=true` **only** if genuinely behind a proxy
- [ ] `NEXT_PUBLIC_SIGNAL_URL` uses `https://`
- [ ] TURN configured and reachable (test at https://icetest.info)
- [ ] Firewall open for TURN: 3478 tcp/udp + the relay UDP range
- [ ] `/health` returns 200 through the load balancer
- [ ] Sticky sessions on, or exactly one replica
- [ ] `RELAY_MAX_BYTES_PER_ROOM` set if the instance is public
- [ ] Verified a real phone ↔ PC transfer over **mobile data**, not just Wi-Fi
