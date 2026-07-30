# Go live — first deployment

Thirty minutes, start to finish. Two services: the signalling server goes up **first**,
because the web app needs its URL at build time.

Prerequisites: the code pushed to a GitHub repo, plus free accounts on
[Railway](https://railway.app) and [Vercel](https://vercel.com).

---

## Step 1 — Signalling server (Railway)

1. **New Project → Deploy from GitHub repo →** pick your repo.
2. **Settings → Root Directory:** leave as `/` (the repo root — the build needs the
   workspace, not just `apps/signal`).
3. **Settings → Config-as-code:** set the path to `apps/signal/railway.json`.
   That file already carries the build command, start command and `/health` check.
4. **Variables →** add these:

   ```
   NODE_ENV=production
   TRUST_PROXY=true
   ENABLE_RELAY=true
   LOG_LEVEL=info
   RELAY_MAX_BYTES_PER_ROOM=5368709120
   ```

   > `TRUST_PROXY=true` is correct **because Railway terminates TLS in front of you**.
   > Without it every visitor looks like one IP and the join rate limiter throttles
   > everyone together. Never set it on a server reachable directly.
   >
   > `RELAY_MAX_BYTES_PER_ROOM` is 5 GB here. It only applies to the fallback path, and it
   > stops a stranger using your instance as free bandwidth. Set `0` for unlimited.

   Leave `PORT` alone — Railway injects it.

5. **Settings → Networking → Generate Domain.** Copy it, e.g.
   `dropbridge-signal-production.up.railway.app`.

6. **Verify before moving on:**

   ```bash
   curl https://YOUR-SIGNAL-DOMAIN/health
   # {"status":"ok","uptimeMs":...,"protocolVersion":1}
   ```

   If this does not return JSON, stop and fix it. Nothing downstream will work.

---

## Step 2 — Web app (Vercel)

1. **Add New → Project →** import the same repo.
2. **Root Directory:** `apps/web`
3. Framework preset: **Next.js** (detected). Leave build settings alone —
   `apps/web/vercel.json` already overrides them for the monorepo.
4. **Environment Variables** (Production), substituting your Railway domain:

   ```
   NEXT_PUBLIC_SIGNAL_URL=https://YOUR-SIGNAL-DOMAIN
   NEXT_PUBLIC_APP_URL=https://YOUR-APP.vercel.app
   NEXT_PUBLIC_ENABLE_RELAY_FALLBACK=true
   ```

   > You will not know your Vercel URL until after the first deploy. Deploy once, copy the
   > URL, set `NEXT_PUBLIC_APP_URL`, then **redeploy**. These values are compiled into the
   > bundle — changing one in the dashboard does nothing until a rebuild.

5. **Deploy.**

---

## Step 3 — Close the loop

Go back to **Railway → Variables** and add your real Vercel origin:

```
CORS_ORIGIN=https://YOUR-APP.vercel.app
```

**This step is not optional.** Until it is set, the signalling server refuses the browser's
origin and pairing fails with no obvious error — the page simply never connects. Use the
exact origin, scheme included, no trailing slash.

Railway redeploys automatically.

---

## Step 4 — Prove it works

1. Open your Vercel URL on your computer → **Show a code**.
2. Open the same URL on your phone → scan the QR (HTTPS now, so the camera works).
3. Send a file both ways.
4. Check the connection badge:
   - **Direct** — peer-to-peer, end-to-end encrypted. Ideal.
   - **Relay** — WebRTC could not connect, bytes are crossing your server. Works, but see
     step 5.

5. **Now the real test:** turn Wi-Fi off on the phone and repeat over mobile data. This is
   the case that decides whether you need TURN.

---

## Step 5 — TURN, if step 4 showed "Relay"

On mobile data, "Relay" is common and means WebRTC could not punch through the carrier's
NAT. Options:

- **Accept it.** It works. Bytes pass through your server and lose the end-to-end guarantee.
  Fine for personal use.
- **Add TURN.** Restores a near-direct, end-to-end encrypted path. Managed services
  (Twilio, Cloudflare Calls, Metered) take minutes; self-hosting coturn is in
  [deployment.md](deployment.md#3-turn).

  Then add to Vercel and redeploy:

  ```
  NEXT_PUBLIC_TURN_URL=turn:your-turn-host:3478
  NEXT_PUBLIC_TURN_USERNAME=...
  NEXT_PUBLIC_TURN_CREDENTIAL=...
  ```

  > Anything in a `NEXT_PUBLIC_*` variable is visible to anyone who opens devtools. For a
  > public instance, issue short-lived TURN credentials instead of a static password —
  > see [deployment.md](deployment.md#long-lived-credentials-are-a-liability).

---

## Step 6 — Put it on your phone's home screen

**Android (Chrome):** menu → *Add to Home screen* → *Install*.
**iPhone (Safari):** Share → *Add to Home Screen*.

You get a real app icon that opens straight to the transfer screen with no browser chrome.

---

## Gotchas, in the order people hit them

| Symptom | Cause |
|---|---|
| Pairing never connects, no error | `CORS_ORIGIN` missing or does not match exactly |
| First pairing each day hangs ~40s | Free tier slept. Railway Hobby (~$5/mo) stays warm |
| Changed an env var, nothing happened | `NEXT_PUBLIC_*` is build-time — redeploy |
| Badge always says "Relay" | No TURN configured |
| QR scanner will not open | Not HTTPS. Fine on Vercel; never works on a plain LAN address |
| Works alone, fails with a friend | Almost always TURN. Test at https://icetest.info |
| Two devices cannot find each other | More than one Railway replica without sticky sessions. Keep `numReplicas: 1` |

---

## Costs

| | |
|---|---|
| Vercel Hobby | Free, comfortably within limits |
| Railway | ~$5/mo Hobby. Free tier sleeps, which is painful for daily use |
| TURN | $0 self-hosted on a small VPS, or usage-based managed |

Files move peer-to-peer, so bandwidth cost is near zero **unless** the relay path engages —
which is the reason `RELAY_MAX_BYTES_PER_ROOM` is set in step 1.
