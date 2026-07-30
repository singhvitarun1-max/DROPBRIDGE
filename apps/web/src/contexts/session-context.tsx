'use client';

import * as React from 'react';
import {
  ErrorCode,
  messageForCode,
  type Transport,
  type TransportKind,
} from '@dropbridge/protocol';
import { buildIceServers, env } from '@/lib/env';
import { ConnectionManager } from '@/services/webrtc/connection-manager';
import { SignalClient, SignalError } from '@/services/socket/client';
import { recentDevices } from '@/services/storage/devices';
import type { ConnectionPhase, PeerState, RoomState } from '@/types/session';
import { useSettings } from './settings-context';

export interface SessionError {
  code: ErrorCode;
  message: string;
}

interface SessionContextValue {
  phase: ConnectionPhase;
  /**
   * The signalling socket is connected and `host`/`join` will actually work.
   *
   * Distinct from `phase === 'idle'`, which is also the state before the socket
   * has ever connected — callers that acted on `idle` alone would fire into a
   * null client and silently do nothing.
   */
  ready: boolean;
  room: RoomState | null;
  peer: PeerState | null;
  transport: Transport | null;
  linkKind: TransportKind | null;
  error: SessionError | null;

  /** Creates a room and shows a code + QR for the other device. */
  host: () => Promise<void>;
  /** Joins an existing room by code. */
  join: (code: string) => Promise<void>;
  /** Leaves the room but keeps the socket, so a new pairing is instant. */
  leave: () => void;
  clearError: () => void;
  /** Forces the server-relay path when a direct link is misbehaving. */
  forceRelay: () => void;
}

const SessionContext = React.createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const { settings, deviceInfo, hydrated } = useSettings();

  const [phase, setPhase] = React.useState<ConnectionPhase>('idle');
  const [ready, setReady] = React.useState(false);
  const [room, setRoom] = React.useState<RoomState | null>(null);
  const [peer, setPeer] = React.useState<PeerState | null>(null);
  const [transport, setTransport] = React.useState<Transport | null>(null);
  const [linkKind, setLinkKind] = React.useState<TransportKind | null>(null);
  const [error, setError] = React.useState<SessionError | null>(null);

  const signalRef = React.useRef<SignalClient | null>(null);
  const managerRef = React.useRef<ConnectionManager | null>(null);
  /** Set by the socket effect; called by `join` to negotiate as the offerer. */
  const startConnectionRef = React.useRef<((initiator: boolean) => void) | null>(null);
  // Read inside socket callbacks, which must not be rebuilt when settings change.
  const settingsRef = React.useRef(settings);
  settingsRef.current = settings;

  const fail = React.useCallback((code: ErrorCode) => {
    setError({ code, message: messageForCode(code) });
    setPhase('error');
  }, []);

  const teardownConnection = React.useCallback(() => {
    managerRef.current?.close();
    managerRef.current = null;
    setTransport(null);
    setLinkKind(null);
  }, []);

  /* ---------------------------------------------------------------------- */
  /* Socket lifecycle                                                       */
  /* ---------------------------------------------------------------------- */

  React.useEffect(() => {
    // Wait for settings so the very first handshake already carries the user's
    // chosen device name rather than announcing a default and renaming after.
    if (!hydrated) return;

    const signal = new SignalClient(env.signalUrl);
    signalRef.current = signal;

    const offs = [
      signal.on('status', (status) => {
        setReady(status === 'connected');
        setPhase((current) => {
          if (status === 'reconnecting') return 'reconnecting';
          if (status === 'error') return 'error';
          if (status === 'connected' && current === 'connecting') return 'idle';
          return current;
        });
      }),

      signal.on('peer:joined', (joined) => {
        setPeer(joined);
        setPhase('pairing');
        recentDevices.remember(joined.device);
        // The host answers; the joining device was told to initiate.
        startConnection(false);
      }),

      signal.on('peer:left', () => {
        setPeer(null);
        teardownConnection();
        setPhase('disconnected');
      }),

      signal.on('peer:renamed', ({ device }) => {
        setPeer((current) => (current ? { ...current, device } : current));
      }),

      signal.on('room:expired', () => {
        setRoom(null);
        setPeer(null);
        teardownConnection();
        fail(ErrorCode.ROOM_EXPIRED);
      }),

      signal.on('error', (code) => fail(code)),
    ];

    function startConnection(initiator: boolean) {
      teardownConnection();

      const manager = new ConnectionManager({
        signal,
        iceServers: buildIceServers({
          url: settingsRef.current.turnUrl,
          username: settingsRef.current.turnUsername,
          credential: settingsRef.current.turnCredential,
        }),
        initiator,
        allowRelayFallback: env.relayFallbackEnabled && settingsRef.current.allowRelayFallback,
      });

      manager.on('transport', (active, kind) => {
        setTransport(active);
        setLinkKind(kind);
        setPhase('connected');
      });

      manager.on('state', (state) => {
        if (state === 'reconnecting') setPhase('reconnecting');
        else if (state === 'connected') setPhase('connected');
        else if (state === 'failed') fail(ErrorCode.CONNECTION_LOST);
      });

      manager.on('error', (code) => fail(code));

      managerRef.current = manager;
      manager.start();
    }

    // Exposed on the ref so `join` can start negotiation as the initiator.
    startConnectionRef.current = startConnection;

    signal.connect();
    setPhase('connecting');

    return () => {
      for (const off of offs) off();
      managerRef.current?.close();
      managerRef.current = null;
      signal.destroy();
      signalRef.current = null;
      setReady(false);
    };
  }, [hydrated, fail, teardownConnection]);

  /* ---------------------------------------------------------------------- */
  /* Keep the peer's view of our name current                               */
  /* ---------------------------------------------------------------------- */

  React.useEffect(() => {
    if (!room || !signalRef.current) return;
    signalRef.current.rename(deviceInfo);
  }, [deviceInfo, room]);

  /* ---------------------------------------------------------------------- */
  /* Actions                                                                */
  /* ---------------------------------------------------------------------- */

  const host = React.useCallback(async () => {
    const signal = signalRef.current;
    if (!signal) return;

    setError(null);
    setPhase('connecting');

    try {
      const result = await signal.createRoom(deviceInfo);
      setRoom({
        roomId: result.roomId,
        code: result.code,
        selfId: result.selfId,
        expiresAt: result.expiresAt,
        isHost: true,
      });
      setPhase('searching');
    } catch (caught) {
      fail(caught instanceof SignalError ? caught.code : ErrorCode.CONNECTION_LOST);
    }
  }, [deviceInfo, fail]);

  const join = React.useCallback(
    async (code: string) => {
      const signal = signalRef.current;
      if (!signal) return;

      setError(null);
      setPhase('pairing');

      try {
        const result = await signal.joinRoom(code, deviceInfo);
        setRoom({
          roomId: result.roomId,
          code,
          selfId: result.selfId,
          expiresAt: result.expiresAt,
          isHost: false,
        });
        setPeer(result.peer);
        recentDevices.remember(result.peer.device);

        // The server hands the joiner the offerer role, which is what stops
        // both devices creating an offer at the same time.
        startConnectionRef.current?.(result.shouldInitiate);
      } catch (caught) {
        fail(caught instanceof SignalError ? caught.code : ErrorCode.CONNECTION_LOST);
      }
    },
    [deviceInfo, fail],
  );

  const leave = React.useCallback(() => {
    teardownConnection();
    void signalRef.current?.leaveRoom().catch(() => {});
    setRoom(null);
    setPeer(null);
    setError(null);
    setPhase('idle');
  }, [teardownConnection]);

  const clearError = React.useCallback(() => {
    setError(null);
    setPhase((current) => (current === 'error' ? 'idle' : current));
  }, []);

  const forceRelay = React.useCallback(() => {
    managerRef.current?.forceRelay();
  }, []);

  const value = React.useMemo(
    () => ({
      phase,
      ready,
      room,
      peer,
      transport,
      linkKind,
      error,
      host,
      join,
      leave,
      clearError,
      forceRelay,
    }),
    [phase, ready, room, peer, transport, linkKind, error, host, join, leave, clearError, forceRelay],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const context = React.useContext(SessionContext);
  if (!context) throw new Error('useSession must be used inside <SessionProvider>');
  return context;
}
