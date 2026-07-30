# Troubleshooting

## Pairing

### "That pairing code is not valid"

The code is wrong, or its room is gone. Codes are single-use and the pairing window is ten
minutes. Generate a fresh one.

Note that a wrong code and a malformed code return the same message on purpose — the server
must not reveal which codes exist.

### "This pairing code has expired"

The ten-minute pairing window elapsed before the second device joined. Only the *pairing*
window expires: once two devices are connected, the room lives as long as they do, so a
long transfer is never cut off by this.

### "This room already has two devices connected"

Rooms are strictly 1:1. If you think you are the second device, the first attempt probably
left a socket behind — wait for the 60-second grace period, or create a new room.

### Stuck on "Searching…"

The room exists and is waiting for the other device.

- Confirm both devices are on the same DropBridge deployment (same URL).
- Check the signalling server is reachable: open `https://<signal-host>/health` — it should
  return `{"status":"ok"}`.
- If `/health` works but pairing does not, it is almost always **CORS**. `CORS_ORIGIN` on the
  server must exactly match the browser's origin, scheme included.

### The QR scanner will not open

Camera access requires a secure context. Over plain HTTP on a LAN address the scanner is
disabled and says so — type the six digits instead, or set up local HTTPS
([deployment.md](deployment.md#local-https)).

On iOS, Safari must be the browser doing the scanning; in-app browsers (Instagram, etc.)
often block camera access entirely.

---

## Connection

### Stuck on "Connecting…" then falls back to Relay

ICE could not find a direct path. The transfer still works, but bytes now pass through the
server and the badge says **Relay**.

Almost always one of:
- **No TURN configured.** This is the usual cause. See [deployment.md](deployment.md#3-turn).
- Symmetric NAT — common on mobile carriers and corporate networks.
- A firewall blocking UDP entirely.

Verify TURN independently at https://icetest.info — if no `relay` candidates appear, TURN is
misconfigured, not DropBridge.

### "A direct connection failed and relay fallback is turned off"

Exactly what it says. Either configure TURN, or re-enable relay (Settings → *Allow server
relay*, and `ENABLE_RELAY=true` on the server).

### The badge says "Relay" and transfers are slow

Expected. Relayed traffic makes two hops through your server and is bounded by that server's
bandwidth, not the local network. Configuring TURN usually restores a near-direct path;
being on the same Wi-Fi almost always does.

### Connection drops mid-transfer

The link is retried automatically and resumes from the last acknowledged chunk. A paired
device that disappears has 60 seconds to reconnect before the room is released.

If it happens repeatedly, one device is probably sleeping. Phones aggressively suspend
background tabs — keep the DropBridge tab in the foreground during a large transfer.

---

## Transfers

### "Expected N bytes but wrote M. The file is incomplete."

The integrity check caught a truncated transfer and **refused to present it as complete**.
This is the system working: a partial file labelled "Done" is far more dangerous, because
you might delete the original.

Retry the transfer. If it recurs on the same file, capture the browser console from both
devices — it indicates a genuine bug, not a network blip.

### "This browser cannot save a file that large"

Only the in-memory sink is available, so the file must fit in RAM (~1–2 GB ceiling).
Settings → *Storage on this browser* shows the current tier.

- **Best:** desktop Chrome or Edge — streams straight to disk, no size limit.
- **Good:** any browser with OPFS — writes to private storage, then downloads.
- **Limited:** older Safari/Firefox — memory only.

### The save dialog never appeared

Only Chrome and Edge on desktop implement `showSaveFilePicker`. Elsewhere the file is
written to private browser storage and a **Save file** button appears when it finishes.
Turning off Settings → *Choose where to save* uses that path everywhere.

### Transfer sits at 0%

The receiver has not accepted yet — nothing moves before consent. If the dialog is not
visible, the receiving tab may be backgrounded; bring it to the front.

### Folder upload only sent some files

`Choose folder` is desktop-only; mobile browsers do not implement directory selection. On a
phone, select files individually. Dragging a folder in works on desktop and walks the whole
tree.

---

## Development

### `pnpm dev` fails with a missing `@dropbridge/protocol`

The protocol package compiles to `dist/` and the apps import that:

```bash
pnpm --filter @dropbridge/protocol build
```

`pnpm dev` does this automatically via Turbo's `^build` dependency; a bare
`next dev` does not.

### Vitest: "this.file.slice(...).arrayBuffer is not a function"

jsdom does not implement `Blob.prototype.arrayBuffer`. `apps/web/vitest.setup.ts` polyfills
it. If you see this, that setup file is not being loaded — check `vitest.config.ts`.

### Playwright tests fail to connect two contexts

Chromium hides local IPs behind mDNS by default, which stops two local contexts finding each
other. The config passes `--disable-features=WebRtcHideLocalIpsWithMdns`; keep it.

The suite allows one retry, because real ICE negotiation on a loaded machine is genuinely
timing-sensitive. A real regression fails both attempts.

### Changing `NEXT_PUBLIC_*` has no effect

They are inlined at build time. Restart `next dev`, or rebuild.

---

## Diagnostics

```bash
curl https://<signal-host>/health        # {"status":"ok",...}
curl https://<signal-host>/metrics       # room counts, never codes
```

In the browser: `chrome://webrtc-internals` (Chrome/Edge) or `about:webrtc` (Firefox) shows
the ICE candidate pairs actually selected — the fastest way to tell a TURN problem from an
application problem.

When reporting a bug, the useful details are: both browsers and OS versions, the connection
badge (Direct / TURN / Relay), whether both devices are on the same network, the file size,
and the console output from **both** devices.
