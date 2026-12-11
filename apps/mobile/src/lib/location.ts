import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { api } from './api';

/** Read the phone's GPS once and send it to the server (driver). Returns false if permission was refused. */
export async function shareMyLocation(): Promise<boolean> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== 'granted') return false;
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  await api.me.shareLocation(pos.coords.latitude, pos.coords.longitude);
  return true;
}

export type HereResult = { ok: true; lat: number; lng: number; accuracyM: number | null } | { ok: false; reason: 'denied' | 'insecure' | 'unavailable' };

/**
 * The browser's / phone's position once, with permission. Used for "my location" on the maps. Not sent to the
 * server by itself; a screen decides what to do with it (search near here, set pickup).
 */
export async function getHere(): Promise<HereResult> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && !window.isSecureContext) return { ok: false, reason: 'insecure' };
    if (!('geolocation' in navigator)) return { ok: false, reason: 'unavailable' };
    return new Promise((resolve) =>
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ ok: true, lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy ?? null }),
        (e) => resolve({ ok: false, reason: e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable' }),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 60_000 },
      ),
    );
  }
  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== 'granted') return { ok: false, reason: 'denied' };
  try {
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return { ok: true, lat: pos.coords.latitude, lng: pos.coords.longitude, accuracyM: pos.coords.accuracy ?? null };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/** "My location" button state for a map screen. */
export function useHere() {
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState<'denied' | 'insecure' | 'unavailable' | null>(null);
  const locate = async () => {
    setLocating(true);
    const r = await getHere();
    setLocating(false);
    if (r.ok) {
      setHere({ lat: r.lat, lng: r.lng });
      setProblem(null);
      return { lat: r.lat, lng: r.lng };
    }
    setProblem(r.reason);
    return null;
  };
  return { here, locating, problem, locate };
}

export interface LiveFix {
  lat: number;
  lng: number;
  accuracyM: number | null;
  /** Degrees from north when the device reports one (usually only while moving). */
  heading: number | null;
  at: number;
}
export type LiveLocationStatus = 'off' | 'asking' | 'on' | 'denied' | 'insecure' | 'unavailable';
/** Accuracy worse than this is shown as "weak GPS". */
export const POOR_ACCURACY_M = 100;

/**
 * Watch the device position for a map screen (driver's own truck, blue dot). Starts on its own only if location
 * permission was already given; otherwise waits for `start()` (the location button), so the browser's permission
 * question appears after a tap, not on page load. Display only: nothing is sent to the server from here
 * (trip GPS sharing is in trip-location.ts). Browsers may pause this when the tab is in the background.
 */
export function useLiveLocation() {
  const [fix, setFix] = useState<LiveFix | null>(null);
  const [status, setStatus] = useState<LiveLocationStatus>('off');
  const stopRef = useRef<(() => void) | null>(null);

  const start = useCallback(async () => {
    if (stopRef.current) return true;
    setStatus('asking');
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && !window.isSecureContext) return setStatus('insecure'), false;
      if (!('geolocation' in navigator)) return setStatus('unavailable'), false;
      const id = navigator.geolocation.watchPosition(
        (p) => {
          setStatus('on');
          const h = p.coords.heading;
          setFix({ lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy ?? null, heading: h != null && !Number.isNaN(h) ? h : null, at: p.timestamp });
        },
        (e) => {
          if (e.code === e.PERMISSION_DENIED) {
            stopRef.current?.();
            setStatus('denied');
          } else setStatus((s) => (s === 'on' ? 'on' : 'unavailable'));
        },
        { enableHighAccuracy: true, maximumAge: 5_000, timeout: 20_000 },
      );
      stopRef.current = () => {
        navigator.geolocation.clearWatch(id);
        stopRef.current = null;
      };
      return true;
    }
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') return setStatus('denied'), false;
    try {
      const sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 3_000, distanceInterval: 5 }, (p) => {
        setStatus('on');
        const h = p.coords.heading;
        setFix({ lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy ?? null, heading: h != null && h >= 0 ? h : null, at: p.timestamp });
      });
      stopRef.current = () => {
        sub.remove();
        stopRef.current = null;
      };
      return true;
    } catch {
      setStatus('unavailable');
      return false;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (Platform.OS === 'web') {
        const q = typeof navigator !== 'undefined' ? navigator.permissions?.query : undefined;
        if (!q) return;
        try {
          const st = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
          if (!cancelled && st.state === 'granted') void start();
        } catch {
          /* older browsers: wait for the button */
        }
      } else {
        const p = await Location.getForegroundPermissionsAsync();
        if (!cancelled && p.status === 'granted') void start();
      }
    })();
    return () => {
      cancelled = true;
      stopRef.current?.();
    };
  }, [start]);

  const problem = status === 'denied' || status === 'insecure' || status === 'unavailable' ? status : null;
  const weak = fix?.accuracyM != null && fix.accuracyM > POOR_ACCURACY_M;
  return { fix, status, problem, weak, start };
}
