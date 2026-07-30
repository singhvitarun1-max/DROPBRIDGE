import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import type {
  Ack,
  ClientToServerEvents,
  DeviceInfo,
  RoomCreateResult,
  RoomJoinResult,
  ServerToClientEvents,
} from '@dropbridge/protocol';
import { createSignalService, type SignalService } from './create-server.js';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const device = (name: string): DeviceInfo => ({
  name,
  kind: 'desktop',
  platform: 'Windows',
  browser: 'Chrome',
});

let service: SignalService;
let url: string;
const open: ClientSocket[] = [];

function client(): Promise<ClientSocket> {
  const socket: ClientSocket = connect(url, {
    transports: ['websocket'],
    forceNew: true,
    reconnection: false,
  });
  open.push(socket);
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

/** Promisified emit-with-ack, so tests read as straight-line code. */
function emit<T>(socket: ClientSocket, event: string, payload: unknown): Promise<Ack<T>> {
  return new Promise((resolve) => {
    (socket.emit as (e: string, p: unknown, cb: (r: Ack<T>) => void) => void)(
      event,
      payload,
      resolve,
    );
  });
}

/** Waits for a server event, failing fast instead of hanging the suite. */
function waitFor<T>(socket: ClientSocket, event: string, timeoutMs = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out waiting for "${event}"`)), timeoutMs);
    (socket as unknown as { once: (e: string, cb: (data: T) => void) => void }).once(
      event,
      (data: T) => {
        clearTimeout(timer);
        resolve(data);
      },
    );
  });
}

/** Creates a room on one socket and joins it from another. */
async function pair(): Promise<{
  host: ClientSocket;
  guest: ClientSocket;
  created: RoomCreateResult;
  joined: RoomJoinResult;
}> {
  const host = await client();
  const guest = await client();

  const createRes = await emit<RoomCreateResult>(host, 'room:create', { device: device('Host') });
  if (!createRes.ok) throw new Error(`create failed: ${createRes.code}`);

  const peerJoined = waitFor(host, 'peer:joined');
  const joinRes = await emit<RoomJoinResult>(guest, 'room:join', {
    code: createRes.data.code,
    device: device('Guest'),
  });
  if (!joinRes.ok) throw new Error(`join failed: ${joinRes.code}`);
  await peerJoined;

  return { host, guest, created: createRes.data, joined: joinRes.data };
}

beforeAll(async () => {
  service = createSignalService();
  const port = await service.listen(0, '127.0.0.1');
  url = `http://127.0.0.1:${port}`;
});

afterEach(() => {
  for (const socket of open.splice(0)) socket.disconnect();
});

afterAll(async () => {
  await service?.close();
});

describe('HTTP surface', () => {
  it('answers a health probe', async () => {
    const res = await fetch(`${url}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'ok' });
  });

  it('advertises capabilities so the client knows if relay exists', async () => {
    const body = (await (await fetch(`${url}/api/capabilities`)).json()) as {
      relayEnabled: boolean;
      protocolVersion: number;
    };
    expect(body.relayEnabled).toBe(true);
    expect(body.protocolVersion).toBe(1);
  });

  it('reports room counts without leaking pairing codes', async () => {
    const { created } = await pair();
    const raw = await (await fetch(`${url}/metrics`)).text();

    expect(JSON.parse(raw)).toMatchObject({ pairedRooms: 1 });
    expect(raw).not.toContain(created.code);
  });
});

describe('pairing', () => {
  it('creates a room and returns a six-digit code', async () => {
    const host = await client();
    const res = await emit<RoomCreateResult>(host, 'room:create', { device: device('Host') });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.code).toMatch(/^\d{6}$/);
    expect(res.data.roomId).toBeTruthy();
  });

  it('pairs two devices and tells each about the other', async () => {
    const host = await client();
    const guest = await client();

    const created = await emit<RoomCreateResult>(host, 'room:create', { device: device('Host') });
    if (!created.ok) throw new Error('create failed');

    const peerJoined = waitFor<{ device: DeviceInfo }>(host, 'peer:joined');
    const joined = await emit<RoomJoinResult>(guest, 'room:join', {
      code: created.data.code,
      device: device('Guest'),
    });

    expect(joined.ok).toBe(true);
    if (!joined.ok) return;

    expect(joined.data.peer.device.name).toBe('Host');
    expect((await peerJoined).device.name).toBe('Guest');
  });

  it('makes the joining device the offerer, so the two can never both offer', async () => {
    const { joined } = await pair();
    expect(joined.shouldInitiate).toBe(true);
  });

  it('rejects an unknown code', async () => {
    const guest = await client();
    const res = await emit(guest, 'room:join', { code: '000001', device: device('Guest') });

    expect(res).toEqual({ ok: false, code: 'INVALID_CODE' });
  });

  it('reports a malformed code identically to a wrong one, giving no oracle', async () => {
    const guest = await client();
    const malformed = await emit(guest, 'room:join', { code: 'abc', device: device('Guest') });
    const wrong = await emit(guest, 'room:join', { code: '000001', device: device('Guest') });

    expect(malformed).toEqual(wrong);
  });

  it('refuses a third device', async () => {
    const { created } = await pair();
    const third = await client();

    const res = await emit(third, 'room:join', { code: created.code, device: device('Third') });
    expect(res).toEqual({ ok: false, code: 'ROOM_FULL' });
  });

  it('notifies the survivor when a peer disconnects', async () => {
    const { host, guest } = await pair();

    const left = waitFor<{ reason: string }>(host, 'peer:left');
    guest.disconnect();

    expect((await left).reason).toBe('disconnect');
  });

  it('propagates a device rename to the other side', async () => {
    const { host, guest } = await pair();

    const renamed = waitFor<{ device: DeviceInfo }>(host, 'peer:renamed');
    await emit(guest, 'room:rename', { device: device('Galaxy S24') });

    expect((await renamed).device.name).toBe('Galaxy S24');
  });
});

describe('WebRTC handshake brokering', () => {
  it('forwards an offer and an answer between the paired devices', async () => {
    const { host, guest } = await pair();

    const offerAtHost = waitFor<{ description: { type: string; sdp: string } }>(
      host,
      'signal:description',
    );
    await emit(guest, 'signal:description', { type: 'offer', sdp: 'v=0 fake-offer' });
    expect((await offerAtHost).description).toMatchObject({ type: 'offer', sdp: 'v=0 fake-offer' });

    const answerAtGuest = waitFor<{ description: { type: string } }>(guest, 'signal:description');
    await emit(host, 'signal:description', { type: 'answer', sdp: 'v=0 fake-answer' });
    expect((await answerAtGuest).description.type).toBe('answer');
  });

  it('forwards ICE candidates', async () => {
    const { host, guest } = await pair();

    const iceAtHost = waitFor<{ candidate: { candidate: string } }>(host, 'signal:ice');
    await emit(guest, 'signal:ice', {
      candidate: 'candidate:1 1 udp 2130706431 192.168.1.5 54321 typ host',
      sdpMid: '0',
      sdpMLineIndex: 0,
    });

    expect((await iceAtHost).candidate.candidate).toContain('typ host');
  });

  it('refuses to route signalling for a socket with no partner', async () => {
    const lonely = await client();
    await emit(lonely, 'room:create', { device: device('Alone') });

    const res = await emit(lonely, 'signal:description', { type: 'offer', sdp: 'v=0' });
    expect(res).toEqual({ ok: false, code: 'PEER_UNAVAILABLE' });
  });

  it('rejects an oversized SDP so a room cannot be used as a message bus', async () => {
    const { guest } = await pair();

    const res = await emit(guest, 'signal:description', { type: 'offer', sdp: 'x'.repeat(70_000) });
    expect(res).toEqual({ ok: false, code: 'BAD_PAYLOAD' });
  });
});

describe('relay fallback', () => {
  it('switches both sides together when one gives up on ICE', async () => {
    const { host, guest } = await pair();

    const hostSwitched = waitFor<{ reason: string }>(host, 'relay:activated');
    const guestSwitched = waitFor<{ reason: string }>(guest, 'relay:activated');
    await emit(guest, 'relay:activate', { reason: 'ice-failed' });

    expect((await hostSwitched).reason).toBe('ice-failed');
    expect((await guestSwitched).reason).toBe('ice-failed');
  });

  it('passes binary chunks through byte-for-byte', async () => {
    const { host, guest } = await pair();
    await emit(guest, 'relay:activate', { reason: 'ice-failed' });

    const payload = new Uint8Array(4096);
    for (let i = 0; i < payload.length; i += 1) payload[i] = i % 256;

    const received = waitFor<ArrayBuffer>(host, 'relay:data');
    guest.emit('relay:data', payload.buffer as ArrayBuffer);

    const bytes = new Uint8Array(await received);
    expect(bytes.byteLength).toBe(4096);
    expect(Array.from(bytes.slice(0, 8))).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(bytes[4095]).toBe(4095 % 256);
  });

  it('passes control frames through', async () => {
    const { host, guest } = await pair();
    await emit(guest, 'relay:activate', { reason: 'manual' });

    const received = waitFor<string>(host, 'relay:control');
    guest.emit('relay:control', JSON.stringify({ type: 'ping', t: 7 }));

    expect(JSON.parse(await received)).toEqual({ type: 'ping', t: 7 });
  });

  it('drops relay traffic until the room has actually switched over', async () => {
    const { host, guest } = await pair();

    let seen = false;
    host.on('relay:data', () => {
      seen = true;
    });
    guest.emit('relay:data', new Uint8Array([1, 2, 3]).buffer as ArrayBuffer);

    await new Promise((r) => setTimeout(r, 250));
    expect(seen).toBe(false);
  });
});
