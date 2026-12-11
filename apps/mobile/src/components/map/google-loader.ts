/// <reference types="google.maps" />
import { GOOGLE_BROWSER_KEY } from './config';

/**
 * Loads the Google Maps JavaScript API once (website only). Rejects if the key is missing, the script can't
 * load, or Google refuses the key (wrong referrer, API not enabled, billing off): the map then falls back to
 * OpenStreetMap and shows why.
 */
let promise: Promise<typeof google.maps> | null = null;
let authFailed = false;
const authListeners = new Set<() => void>();

export const googleAuthFailed = () => authFailed;
/** Google calls window.gm_authFailure after the map is shown when the key is rejected. */
export function onGoogleAuthFailure(fn: () => void) {
  authListeners.add(fn);
  return () => void authListeners.delete(fn);
}

export function loadGoogleMaps(): Promise<typeof google.maps> {
  if (promise) return promise;
  promise = new Promise<typeof google.maps>((resolve, reject) => {
    if (!GOOGLE_BROWSER_KEY) return reject(new Error('NO_KEY'));
    const w = window as unknown as { google?: typeof google; gm_authFailure?: () => void; __gkMapsReady?: () => void };
    w.gm_authFailure = () => {
      authFailed = true;
      authListeners.forEach((l) => l());
      reject(new Error('AUTH_FAILED'));
    };
    w.__gkMapsReady = async () => {
      try {
        await Promise.all([google.maps.importLibrary('maps'), google.maps.importLibrary('marker')]);
        resolve(google.maps);
      } catch (e) {
        reject(e as Error);
      }
    };
    const s = document.createElement('script');
    const qs = new URLSearchParams({ key: GOOGLE_BROWSER_KEY, v: 'weekly', loading: 'async', callback: '__gkMapsReady', region: 'IN', language: document.documentElement.lang === 'hi' ? 'hi' : 'en' });
    s.src = `https://maps.googleapis.com/maps/api/js?${qs}`;
    s.async = true;
    s.onerror = () => reject(new Error('SCRIPT_FAILED'));
    document.head.appendChild(s);
    setTimeout(() => reject(new Error('TIMEOUT')), 15000);
  });
  // A failed load can be retried after a page reload only (Google's script can't be loaded twice).
  return promise;
}
