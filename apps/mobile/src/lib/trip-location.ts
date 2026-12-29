import { ApiError } from '@goodskart/api-client';
import type { TrackingLocationInput } from '@goodskart/shared-types';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { api, session } from './api';
import { emitLocation } from './live';
import { tokenStorage } from './storage';

/**
 * Driver location sharing during a trip (Start Trip → Complete Trip).
 *
 * Foreground: watchPositionAsync while the app is open, sent over Socket.IO (HTTP if the socket is down).
 * Background: a TaskManager location task, ONLY in a development/production build. Expo Go cannot run
 * background location on iOS or Android, so there the screen tells the driver to keep the app open.
 * The server refuses fixes once the trip is completed or cancelled, and sharing stops by itself then.
 */

export const LOCATION_TASK = 'goodskart-trip-location';
const ACTIVE_KEY = 'gk.trip.active';

/** Expo Go = "storeClient". Background location needs a dev build (expo-dev-client / EAS build). */
export const backgroundSupported = Platform.OS !== 'web' && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

export type SharingMode = 'off' | 'foreground' | 'background';
export interface SharingState {
  bookingId: string | null;
  mode: SharingMode;
  lastSentAt: string | null;
  /**
   * 'denied' = location permission refused; 'ended' = server says the trip is over;
   * 'insecure' = website opened over plain http on another device (browsers only give GPS to https or localhost).
   */
  problem: 'denied' | 'ended' | 'error' | 'insecure' | null;
}

let state: SharingState = { bookingId: null, mode: 'off', lastSentAt: null, problem: null };
const listeners = new Set<(s: SharingState) => void>();
const set = (patch: Partial<SharingState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l(state));
};
let watcher: Location.LocationSubscription | null = null;
let webWatch: number | null = null;

const toFix = (bookingId: string, c: Location.LocationObject): TrackingLocationInput => ({
  bookingId,
  lat: c.coords.latitude,
  lng: c.coords.longitude,
  accuracyM: c.coords.accuracy ?? null,
  heading: c.coords.heading != null && c.coords.heading >= 0 ? c.coords.heading : null,
  speedKmph: c.coords.speed != null && c.coords.speed >= 0 ? Math.round(c.coords.speed * 3.6) : null,
  at: new Date(c.timestamp).toISOString(),
});

const webFix = (bookingId: string, p: GeolocationPosition): TrackingLocationInput => ({
  bookingId,
  lat: p.coords.latitude,
  lng: p.coords.longitude,
  accuracyM: p.coords.accuracy,
  heading: p.coords.heading,
  speedKmph: p.coords.speed != null ? Math.round(p.coords.speed * 3.6) : null,
  at: new Date(p.timestamp).toISOString(),
});

/** Socket first, HTTP as fallback. Stops sharing if the server says tracking is off. */
async function send(fix: TrackingLocationInput) {
  const ack = await emitLocation(fix);
  if (ack && !ack.ok) {
    if (ack.code === 'TRACKING_OFF') return void stopSharing('ended');
    if (ack.code !== 'TOKEN_EXPIRED') return set({ problem: 'error' });
  }
  if (!ack || !ack.ok) {
    try {
      const { bookingId, ...rest } = fix;
      await api.bookings.sendLocation(bookingId, rest);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'TRACKING_OFF') return void stopSharing('ended');
      // Weak or no network: keep the newest fix and send it as soon as the connection is back.
      pendingFix = fix;
      return set({ problem: 'error' });
    }
  }
  pendingFix = null;
  set({ lastSentAt: new Date().toISOString(), problem: null });
}

let pendingFix: TrackingLocationInput | null = null;
if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('online', () => {
    if (pendingFix && state.bookingId === pendingFix.bookingId) void send(pendingFix);
  });
  // Phones pause GPS for background tabs; when the driver comes back to the page, send a fresh fix at once.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || webWatch == null || !state.bookingId) return;
    const id = state.bookingId;
    navigator.geolocation.getCurrentPosition(
      (p) => void send(webFix(id, p)),
      () => undefined,
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 15_000 },
    );
  });
}

/**
 * One fresh fix before "Goods Loaded" / "Complete Trip". A parked phone sends nothing new, so without this the
 * server would judge the step by an old position. Gives up quietly after a few seconds: the server then asks.
 */
export async function sendFixNow(bookingId: string): Promise<void> {
  const fix = async () => {
    if (Platform.OS === 'web') {
      const geo = globalThis.navigator?.geolocation;
      if (!geo || (typeof window !== 'undefined' && window.isSecureContext === false)) return;
      const p = await new Promise<GeolocationPosition>((resolve, reject) => geo.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, maximumAge: 5000, timeout: 7000 }));
      await send(webFix(bookingId, p));
    } else {
      if ((await Location.getForegroundPermissionsAsync()).status !== 'granted') return;
      await send(toFix(bookingId, await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })));
    }
  };
  await Promise.race([fix().catch(() => undefined), new Promise<void>((r) => setTimeout(r, 8000))]);
}

/** Start (or resume) sharing for a live trip. Returns false if location permission was refused. */
let starting: Promise<boolean> | null = null;
export function startSharing(bookingId: string): Promise<boolean> {
  // Start Trip and the screen's "trip is live" effect both ask at once: run one start at a time, so two GPS
  // watchers never run side by side and a late stop can't switch off the one that just started.
  const run = async () => {
    if (starting) await starting.catch(() => undefined);
    return startSharingNow(bookingId);
  };
  const p = run();
  starting = p;
  void p.finally(() => {
    if (starting === p) starting = null;
  });
  return p;
}

async function startSharingNow(bookingId: string): Promise<boolean> {
  if (state.bookingId === bookingId && state.mode !== 'off') return true;
  await stopSharing();
  if (Platform.OS === 'web') return startWeb(bookingId);
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') {
    set({ bookingId, mode: 'off', problem: 'denied' });
    return false;
  }
  set({ bookingId, mode: 'foreground', problem: null });
  await tokenStorage.set(ACTIVE_KEY, bookingId);
  // First fix right away, so the supplier sees the truck as soon as the trip starts.
  Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })
    .then((p) => send(toFix(bookingId, p)))
    .catch(() => undefined);
  watcher = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 15_000, distanceInterval: 50 }, (p) => {
    if (state.bookingId) void send(toFix(state.bookingId, p));
  });
  if (backgroundSupported) {
    try {
      const bg = await Location.requestBackgroundPermissionsAsync();
      if (bg.status === 'granted') {
        await Location.startLocationUpdatesAsync(LOCATION_TASK, {
          accuracy: Location.Accuracy.High,
          timeInterval: 30_000,
          distanceInterval: 100,
          pausesUpdatesAutomatically: false,
          showsBackgroundLocationIndicator: true,
          activityType: Location.ActivityType.AutomotiveNavigation,
          foregroundService: { notificationTitle: 'Apna Vahaan trip is live', notificationBody: 'Sharing your truck location with the supplier until you complete the trip.', notificationColor: '#1E5EFF' },
        });
        set({ mode: 'background' });
      }
    } catch {
      /* stays in foreground mode */
    }
  }
  return true;
}

/**
 * Browsers report a new position every second or so while moving. Send at most one fix every WEB_SEND_MS
 * (always the newest), which keeps the truck moving smoothly for the supplier without flooding the free server.
 */
const WEB_SEND_MS = 4000;
let lastWebSend = 0;
let queuedFix: TrackingLocationInput | null = null;
let queuedTimer: ReturnType<typeof setTimeout> | null = null;
function throttledSend(fix: TrackingLocationInput) {
  const wait = lastWebSend + WEB_SEND_MS - Date.now();
  if (wait <= 0) {
    lastWebSend = Date.now();
    void send(fix);
    return;
  }
  queuedFix = fix;
  queuedTimer ??= setTimeout(() => {
    queuedTimer = null;
    const f = queuedFix;
    queuedFix = null;
    if (f && state.bookingId === f.bookingId && state.mode !== 'off') {
      lastWebSend = Date.now();
      void send(f);
    }
  }, wait);
}

/**
 * Website: navigator.geolocation while the page is open, plus a screen wake lock so the phone does not go to
 * sleep (a sleeping phone stops sending). Browsers give GPS only to https pages and to localhost.
 */
function startWeb(bookingId: string): boolean {
  const geo = globalThis.navigator?.geolocation;
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    set({ bookingId, mode: 'off', problem: 'insecure' });
    return false;
  }
  if (!geo) {
    set({ bookingId, mode: 'off', problem: 'error' });
    return false;
  }
  set({ bookingId, mode: 'foreground', problem: null });
  void keepScreenOn(true);
  webWatch = geo.watchPosition(
    (p) => throttledSend(webFix(bookingId, p)),
    // Only a refused permission stops sharing. "Position unavailable" / timeout are normal on a moving phone
    // (tunnels, flyovers, indoors): keep the watch running, the next good fix goes out by itself.
    (e) => (e.code === 1 ? set({ problem: 'denied', mode: 'off' }) : set({ problem: 'error' })),
    { enableHighAccuracy: true, maximumAge: 15_000 },
  );
  return true;
}

/** Screen Wake Lock (Chrome/Edge/Safari 16.4+). Re-taken when the page becomes visible again. Silent if unsupported. */
type WakeLock = { release: () => Promise<void> };
let wakeLock: WakeLock | null = null;
let wakeWanted = false;
async function keepScreenOn(on: boolean) {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  wakeWanted = on;
  const wl = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<WakeLock> } }).wakeLock;
  if (!on) {
    await wakeLock?.release().catch(() => undefined);
    wakeLock = null;
    return;
  }
  if (!wl || wakeLock) return;
  try {
    wakeLock = await wl.request('screen');
  } catch {
    wakeLock = null;
  }
}
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && wakeWanted) {
      wakeLock = null;
      void keepScreenOn(true);
    }
  });
}

export async function stopSharing(problem: SharingState['problem'] = null) {
  watcher?.remove();
  watcher = null;
  if (webWatch != null) globalThis.navigator?.geolocation?.clearWatch(webWatch);
  webWatch = null;
  void keepScreenOn(false);
  if (backgroundSupported) {
    try {
      if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
    } catch {
      /* not started */
    }
  }
  if (Platform.OS !== 'web') await tokenStorage.remove(ACTIVE_KEY).catch(() => undefined);
  set({ bookingId: null, mode: 'off', problem });
}

export function useSharing(): SharingState {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    // Catch up on any change made between the first render and this subscription (e.g. Start Trip turning sharing on).
    setS(state);
    return () => void listeners.delete(setS);
  }, []);
  return s;
}

// Background task (dev/production builds only). Defined at import time, as TaskManager requires.
if (backgroundSupported) {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
    if (error || !data?.locations?.length) return;
    const bookingId = await tokenStorage.get(ACTIVE_KEY);
    if (!bookingId) return;
    await session.load();
    const last = data.locations[data.locations.length - 1]!;
    try {
      const { bookingId: _, ...fix } = toFix(bookingId, last);
      await api.bookings.sendLocation(bookingId, fix);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'TRACKING_OFF') {
        await tokenStorage.remove(ACTIVE_KEY);
        await Location.stopLocationUpdatesAsync(LOCATION_TASK).catch(() => undefined);
      }
    }
  });
}
