# DropBridge

**Transfer files instantly between your devices. No cables. No login. No limits.**

Open the site on two devices, pair with a six-digit code or a QR scan, and files move
directly between them over an encrypted WebRTC data channel. Nothing is uploaded, nothing
is stored, and there is no account.

Works on Android, iPhone, Windows, macOS and Linux — anything with a modern browser.

---

## Contents

- [How it works](#how-it-works)
- [Quick start](#quick-start)
- [Project layout](#project-layout)
- [Environment variables](#environment-variables)
- [Scripts](#scripts)
- [Testing](#testing)
- [Deployment](#deployment)
- [Documentation](#documentation)

---

## How it works

```
Device A (sender)                              Device B (receiver)
       │                                                │
       │────────── Socket.IO signalling ────────────────│   room join, SDP, ICE
       │              (apps/signal)                     │   ~2 KB total
       │                                                │
       └────────── RTCDataChannel (DTLS) ───────────────┘   file bytes
                            │                               never touch the server
                     [ if ICE fails ]
                            │
       └────────── WebSocket relay ─────────────────────┘   last resort, opt-out
```

The server introduces the two devices and then gets out of the way. It holds room state in
memory only — no database, no disk, no logging of codes or filenames.

Three transports sit behind one interface, tried in order:

| Path | When | Encryption |
|---|---|---|
| **Direct P2P** | Same network, or NAT traversal succeeds | End-to-end (DTLS) |
| **TURN** | Direct fails, TURN configured | End-to-end (DTLS) |
| **Server relay** | Both fail | Transport-only (TLS to the server) |

The relay is a deliberate trade-off: without it, transfers simply fail on symmetric-NAT and
some mobile carrier networks. It streams chunks straight through without buffering or
storing them, and it can be disabled per-deployment (`ENABLE_RELAY=false`) or per-user in
Settings. See [docs/architecture.md](docs/architecture.md#security-model) for the honest
version of the security story.

---

## Quick start

**Requirements:** Node 20+, pnpm 9+

```bash
git clone <your-repo-url> dropbridge
cd dropbridge
pnpm install
cp .env.example .env
cp .env.example apps/web/.env.local
pnpm dev
```

Open http://localhost:3000 on your computer, and the same URL on another device on the same
Wi-Fi (use your machine's LAN IP, e.g. `http://192.168.1.20:3000`).

> **Testing with a phone?** Browsers only allow camera access (for QR scanning) over HTTPS or
> on `localhost`. Over a plain-HTTP LAN address the code entry still works — the scanner is
> disabled with an explanation. See [docs/deployment.md](docs/deployment.md#local-https) for
> a quick HTTPS setup.

---

## Project layout

```
dropbridge/
├── apps/
│   ├── web/                     Next.js 15 · React 19 · TypeScript · Tailwind v4
│   │   └── src/
│   │       ├── app/             Routes: /, /share, /history, /settings
│   │       ├── components/      ui · pairing · transfer · device · landing · shell
│   │       ├── contexts/        settings · session · transfer
│   │       ├── hooks/           notifications
│   │       ├── lib/             format · device-detect · file-icons · env · utils
│   │       ├── services/        socket · webrtc · relay · transfer · storage
│   │       └── types/           session · transfer
│   └── signal/                  Express · Socket.IO signalling + relay
│       └── src/                 rooms · codes · rate-limit · socket · app
├── packages/
│   ├── protocol/                Shared wire protocol, events, zod schemas
│   └── tsconfig/                Base TypeScript configs
├── docs/                        architecture · deployment · troubleshooting
├── tests/e2e/                   Playwright — two contexts, real WebRTC
└── docker-compose.yml           web + signal + optional coturn
```

`packages/protocol` is the contract. Both apps import it, so the signalling and wire formats
cannot drift apart.

---

## Environment variables

Full annotated list in [`.env.example`](.env.example). The ones that matter:

| Variable | Default | Notes |
|---|---|---|
| `NEXT_PUBLIC_SIGNAL_URL` | `http://localhost:4000` | Must be `https://` in production |
| `NEXT_PUBLIC_TURN_URL` | *(empty)* | **Set this for real-world reliability** |
| `NEXT_PUBLIC_ENABLE_RELAY_FALLBACK` | `true` | `false` for strict P2P-only |
| `CORS_ORIGIN` | `http://localhost:3000` | Comma-separated, or `*` |
| `ROOM_TTL_MS` | `600000` | Pairing window only — paired rooms never time out |
| `JOIN_RATE_LIMIT` | `20` | Per IP per minute; blunts code brute-forcing |
| `TRUST_PROXY` | `false` | Only enable behind a proxy you control |

`NEXT_PUBLIC_*` values are **inlined at build time**, not read at runtime. Changing one means
rebuilding the web app.

---

## Scripts

```bash
pnpm dev              # web (:3000) + signal (:4000)
pnpm build            # build everything
pnpm typecheck        # strict TypeScript across the workspace
pnpm test             # unit + integration (Vitest)
pnpm test:e2e         # Playwright, boots both servers itself
pnpm lint             # ESLint
pnpm format           # Prettier
```

---

## Testing

| Layer | Tool | What it covers |
|---|---|---|
| **Unit** | Vitest | Frame encode/decode, chunking, rate/ETA maths, formatters, UA detection, zod schemas |
| **Integration** | Vitest + socket.io-client | Real server on an ephemeral port: pairing, SDP/ICE relay, room limits, TTL, rate limiting, relay pass-through |
| **E2E** | Playwright | Two browser contexts, real WebRTC: pairing, transfer with **SHA-256 verification**, multi-file, decline, zero-byte, disconnect |

The E2E suite hashes the sent bytes and the received bytes and asserts they match — a
transfer that reports "Done" but delivers a truncated file fails the test.

```bash
pnpm test
pnpm test:e2e
```

---

## Deployment

**Frontend → Vercel**, **signalling → Railway / Render / Fly / your own Docker host.**

```bash
docker compose up --build                  # web + signal
docker compose --profile turn up --build   # also runs coturn
```

The signalling server keeps rooms in process memory, so if you run more than one replica you
**must** enable sticky sessions. Full instructions, including TURN setup and the HTTPS
requirements, are in [docs/deployment.md](docs/deployment.md).

---

## Documentation

- **[docs/GO-LIVE.md](docs/GO-LIVE.md)** — first deployment, click by click, in ~30 minutes
- **[docs/architecture.md](docs/architecture.md)** — data flow, wire protocol, transport
  selection, the receiver storage tiers, and the security model
- **[docs/deployment.md](docs/deployment.md)** — Vercel, Railway/Render, Docker, TURN, scaling
- **[docs/troubleshooting.md](docs/troubleshooting.md)** — why a transfer failed, and what to do

---

## Known limits

Stated plainly rather than buried:

- **A TURN server is not optional in practice.** Without one, transfers fail on symmetric NAT
  and many mobile networks. The relay fallback covers this, at the cost of the end-to-end
  guarantee.
- **Resume is within a session.** Pause, resume, cancel, per-chunk retry and reconnect-and-
  continue all work. Resuming after a page reload does not — that would mean persisting
  partial file data, which contradicts the "nothing stored" promise.
- **Safari and Firefox cannot stream to a chosen location.** They lack the File System Access
  API, so large files route through private browser storage and are downloaded at the end.
  Settings shows which tier the current browser is on.
- **Cross-device testing needs real devices.** Automated tests cover two contexts on one
  machine, which cannot exercise TURN or the relay path for real.

---

## Licence

MIT
