import type { TrackInfo, TrackingAck, TrackingLocationInput } from '@goodskart/shared-types';
import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { accessToken, api, apiOrigin, refreshAccessToken } from './api';

/**
 * One Socket.IO connection to the API's /tracking namespace, shared by every screen.
 * The access token is sent on every (re)connect; when it has expired the app refreshes it and reconnects.
 */
let socket: Socket | null = null;

export function trackingSocket(): Socket {
  if (socket) return socket;
  const s = io(`${apiOrigin()}/tracking`, {
    // WebSocket first; if a network blocks it (some office/mobile proxies), fall back to HTTP long-polling.
    transports: ['websocket', 'polling'],
    tryAllTransports: true,
    auth: (cb) => cb({ token: accessToken() }),
    reconnectionDelay: 2000,
    reconnectionDelayMax: 30_000,
  });
  const renew = async () => {
    try {
      if (!(await refreshAccessToken()) || socket !== s) return;
      s.disconnect();
      s.connect();
    } catch {
      // Server not reachable right now: try again shortly (screens keep polling over HTTP meanwhile).
      setTimeout(() => {
        if (socket === s) void renew();
      }, 15_000);
    }
  };
  s.on('connect_error', (err) => {
    if (err.message === 'TOKEN_EXPIRED') void renew();
  });
  s.on('auth:error', () => void renew());
  socket = s;
  return s;
}

/** Sign-out: drop the connection so the next user gets a fresh one. */
export function closeTrackingSocket() {
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
}

/** Driver: send a fix over the socket. Resolves null when the socket is not connected (caller falls back to HTTP). */
export async function emitLocation(fix: TrackingLocationInput): Promise<TrackingAck | null> {
  const s = trackingSocket();
  if (!s.connected) return null;
  try {
    return (await s.timeout(8000).emitWithAck('driver:location', fix)) as TrackingAck;
  } catch {
    return null;
  }
}

const POLL_MS = 20_000;

/**
 * Live trip state for the supplier or the driver: first loaded over HTTP, then pushed over Socket.IO
 * (`track:update`, `track:ended`). If the socket is down it re-reads over HTTP every 20 s instead.
 */
export function useLiveTrack(bookingId: string | undefined) {
  const [track, setTrack] = useState<TrackInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  /** When the screen last got fresh data from the server (socket push or HTTP). */
  const [syncedAt, setSyncedAt] = useState<number | null>(null);
  const [online, setOnline] = useState(typeof navigator === 'undefined' || navigator.onLine !== false);
  const idRef = useRef(bookingId);
  idRef.current = bookingId;

  const refetch = async () => {
    if (!idRef.current) return;
    try {
      setTrack(await api.bookings.track(idRef.current));
      setSyncedAt(Date.now());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!bookingId) return;
    setLoading(true);
    void refetch();
    const s = trackingSocket();
    const join = async () => {
      setConnected(true);
      try {
        const ack = (await s.timeout(8000).emitWithAck('track:join', { bookingId })) as TrackingAck;
        if (ack.ok && ack.track) {
          setTrack(ack.track);
          setSyncedAt(Date.now());
        }
      } catch {
        /* polling covers it */
      }
    };
    const onUpdate = (t: TrackInfo) => {
      if (t.bookingId !== idRef.current) return;
      setTrack(t);
      setSyncedAt(Date.now());
    };
    // Website: reconnect as soon as the network comes back, and refresh when the tab is shown again
    // (phones pause background tabs, so the screen may be minutes old).
    const onNetUp = () => {
      setOnline(true);
      if (!s.connected) s.connect();
      void refetch();
    };
    const onNetDown = () => setOnline(false);
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        if (!s.connected) s.connect();
        void refetch();
      }
    };
    const web = typeof window !== 'undefined' && typeof window.addEventListener === 'function';
    if (web) {
      window.addEventListener('online', onNetUp);
      window.addEventListener('offline', onNetDown);
      document.addEventListener('visibilitychange', onVisible);
    }
    const onDown = () => setConnected(false);
    s.on('connect', join);
    s.on('disconnect', onDown);
    s.on('track:update', onUpdate);
    s.on('track:ended', onUpdate);
    if (s.connected) void join();
    else s.connect();
    const poll = setInterval(() => {
      if (!s.connected) void refetch();
    }, POLL_MS);
    return () => {
      clearInterval(poll);
      if (web) {
        window.removeEventListener('online', onNetUp);
        window.removeEventListener('offline', onNetDown);
        document.removeEventListener('visibilitychange', onVisible);
      }
      s.off('connect', join);
      s.off('disconnect', onDown);
      s.off('track:update', onUpdate);
      s.off('track:ended', onUpdate);
      if (s.connected) s.emit('track:leave', { bookingId });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingId]);

  return { track, setTrack, error, loading, connected, online, syncedAt, refetch };
}
