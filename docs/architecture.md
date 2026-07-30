# Architecture

## The shape of the system

DropBridge is two processes and one shared contract.

```
┌──────────────────────┐                          ┌──────────────────────┐
│   Device A (web)     │                          │   Device B (web)     │
│  apps/web            │                          │  apps/web            │
│                      │                          │                      │
│  SettingsContext     │                          │  SettingsContext     │
│  SessionContext ─────┼──── Socket.IO ───────────┼───► SessionContext   │
│  TransferContext     │    (apps/signal)         │     TransferContext  │
│        │             │                          │            │         │
│  TransferEngine      │                          │  TransferEngine      │
│        │             │                          │            │         │
│    Transport ◄───────┼─── RTCDataChannel ───────┼───► Transport        │
└──────────────────────┘      (file bytes)        └──────────────────────┘
                                    │
                       packages/protocol defines every
                       message that crosses either link
```

The signalling server never sees a file. It exchanges ~2 KB of SDP and ICE candidates and
then has no further role — unless the relay fallback engages, which is covered below.

---

## Sequence of a transfer

```
A: POST room:create              ──► server allocates a 6-digit code, TTL 10 min
A: shows code + QR

B: room:join { code }            ──► server validates, links the pair
                                 ◄── returns peer info + shouldInitiate: true
   server ──► A: peer:joined

B: creates RTCPeerConnection, two data channels, sends offer
   A ◄── signal:description (offer)
   A: sends answer  ──►  B
   both: trickle ICE candidates through the server

   data channels open  ──►  phase = "connected"

A: control  batch-offer { files[], totalBytes }
B: shows Accept / Decline dialog
B: control  batch-accept { acceptedFileIds }

A: control  file-start { fileId, chunkSize, totalChunks, startSeq }
A: data     [chunk 0][chunk 1]…[chunk n]      ← 64 KiB frames
B: control  file-ack { seq }                   ← every 256 chunks or 500 ms
A: control  file-complete
B:          waits until chunks received == totalChunks
B: control  file-done { bytesWritten }
```

### Why the joiner always offers

The server returns `shouldInitiate: true` to whoever joins. Fixing the offerer role at the
point of pairing removes the possibility of **glare** — both peers creating an offer at once
— without needing perfect-negotiation logic on the client.

### Why `file-complete` does not mean "done"

Control and data run on **separate SCTP streams**. There is no ordering guarantee between
them, so `file-complete` regularly arrives while the last chunks are still in flight.

The receiver therefore treats `file-complete` only as "the sender has stopped pushing", and
decides completion from `expectedSeq >= totalChunks`. On close it also asserts
`bytesWritten === expectedSize` and fails the transfer if they differ.

This is not theoretical. An earlier build used two channels *and* trusted `file-complete`,
and it silently produced truncated files that the UI cheerfully labelled "Done" — the worst
possible failure, because the user deletes the original believing it arrived.

---

## Wire protocol (`packages/protocol`)

Two logical streams, exposed separately by the `Transport` interface.

**Control** — JSON text, ordered and reliable:

| Message | Direction | Purpose |
|---|---|---|
| `hello` | both | Protocol version, max chunk size, capabilities |
| `batch-offer` / `batch-accept` / `batch-decline` | S → R / R → S | Consent before any bytes move |
| `file-start` | S → R | Chunk size, total chunks, resume point |
| `file-ack` | R → S | Cumulative ACK; also releases the flow-control window |
| `chunk-nack` | R → S | Missing sequence range |
| `file-complete` / `file-done` | S → R / R → S | End of send / end of write |
| `pause` / `resume` / `cancel` | both | Queue control |
| `error` | both | Typed failure code |
| `ping` / `pong` | both | RTT |

**Data** — binary frames:

```
byte  0        : frame kind (0x01 = FILE_CHUNK)
bytes 1–4      : fileId   (uint32 BE)
bytes 5–8      : seq      (uint32 BE)
bytes 9…       : payload  (≤ 64 KiB)
```

Splitting control from data means a burst of file chunks can never delay a `cancel` sitting
behind it in the same queue.

### Chunk size

16 KiB is the floor every browser has always accepted. Modern engines handle 64 KiB, which
roughly quadruples throughput. Peers advertise a maximum in `hello` and take the smaller —
so a current Chrome talking to an old Safari drops to 16 KiB automatically.

---

## Flow control

Two independent mechanisms, because they solve different problems:

**Transport backpressure** bounds the *network* buffer. The sender stops at 8 MB queued and
resumes on `bufferedamountlow`. Without it, reading from disk outruns the channel and the
tab dies on a large file.

**ACK window** bounds the *receiver*. The sender stays within 2048 unacknowledged chunks
(128 MB) of the last confirmed write. Transport backpressure alone is not enough: a phone
writing to OPFS off fast Wi-Fi acknowledges far more slowly than the channel drains, and
without this its write queue would grow for the whole transfer.

---

## Receiver storage tiers

One `FileSink` interface, three implementations, chosen at runtime by capability:

| Tier | Mechanism | Size limit | Browsers |
|---|---|---|---|
| **FSA** | `showSaveFilePicker` → `createWritable()` | Disk | Chrome, Edge (desktop) |
| **OPFS** | Origin-private FS → download at the end | Storage quota | Chrome, Edge, Firefox, Safari 17+ |
| **Memory** | Blob parts → object URL | ~1–2 GB | Everything |

The picker must be opened from a user gesture, which is why the **Accept button** triggers
it rather than the transfer engine — by the time the engine runs, the gesture is spent.

The OPFS tier returns a disk-backed `File`, so creating a download URL stays O(1) in memory
regardless of size. Interrupted transfers leave scratch files behind; Settings → *Clear
leftover files* purges them.

---

## Transport selection

`ConnectionManager` escalates only after a genuine failure:

1. **Direct P2P.** STUN discovers public addresses; ICE finds a path.
2. **TURN**, if configured. Handled inside ICE — no application logic.
3. **Server relay.** Triggered by `iceFailed`, or by a 12-second connect timeout (ICE can
   sit in `checking` forever on a network that will never connect).

The switch goes through the server so **both peers flip together**; whichever side noticed
first, they end up on the same transport.

`WebRtcTransport` reads the selected candidate pair from `getStats()` to distinguish a
direct link from a TURN-relayed one, purely so the UI can explain why a transfer is slower
than expected.

---

## Security model

Stated precisely, because "encrypted" is easy to overclaim.

**What is true on every path:**
- No account, no cookie, no tracking, no persistent server identifier.
- The server stores nothing on disk and holds room state in memory only. Process restart
  destroys every room.
- Pairing codes come from `crypto.randomInt`, not `Math.random` — with a predictable PRNG,
  being issued one code would help you guess someone else's.
- Join attempts are rate limited per IP (20/min default), making the 10⁶ code space
  impractical to brute-force within a room's lifetime.
- A malformed code and a wrong code return the **same** error, so the endpoint is not an
  oracle for which rooms exist.
- Rooms are hard-capped at two peers; a third socket is refused.
- Every message is routed by looking up the sender's own room server-side. A client can
  never address a room it is not in.
- SDP and ICE payloads are size-capped so a room cannot be repurposed as a free message bus.
- Codes, filenames and file bytes are never logged.

**On the direct and TURN paths:**
- File bytes are encrypted end-to-end by DTLS, which WebRTC mandates. The server sees only
  the handshake.

**On the server-relay path:**
- Bytes pass through the server in TLS transit but are **not** end-to-end encrypted. They are
  forwarded synchronously and never buffered, queued or written to disk — but a malicious or
  compromised server could read them.
- This path only engages after direct and TURN have both failed, it is announced in the UI
  with a distinct badge and tooltip, and it can be disabled by the operator
  (`ENABLE_RELAY=false`) or the user (Settings → *Allow server relay*).

**Not implemented:** application-layer encryption that would make relayed bytes opaque to the
server. That is the natural next step, and the `Transport` seam is where it belongs — a
layer that encrypts before `sendData` and decrypts after `data`, keyed by a secret derived
from the pairing code. It is not shipped, and this document does not pretend otherwise.

---

## Extension points

The `Transport` interface is the seam. Everything above it — the engine, the queue, the UI —
is written once and never learns which transport it has. Roadmap items land as new control
messages over an existing transport, not new plumbing:

| Feature | Where it goes |
|---|---|
| Text / clipboard sharing | New `ControlMessage` variants |
| Chat | Same |
| Password-protected rooms | Server: verify a hash at `room:join` |
| E2E-encrypted rooms | Wrap `Transport` with an encrypting decorator |
| Multiple peers | Relax `MAX_PEERS_PER_ROOM`; engine already keys state by peer |
| Cloud backup / accounts | New service alongside `apps/signal`; the web app has no auth assumptions to unpick |
