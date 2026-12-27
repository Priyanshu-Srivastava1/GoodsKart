import { ApiError, createApiClient } from '@goodskart/api-client';
import type { TokenPair } from '@goodskart/shared-types';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { tokenStorage } from './storage';

/**
 * API base URL.
 * Website: EXPO_PUBLIC_WEB_API_URL if set (the live site, e.g. https://api.goodskart.in/api/v1), else port 4000
 * on the same computer that served the page.
 * Phone app (later): EXPO_PUBLIC_API_URL, else the dev machine's LAN IP from the Expo dev server, else localhost.
 */
function resolveBaseUrl(): string {
  if (Platform.OS === 'web' && process.env.EXPO_PUBLIC_WEB_API_URL) return process.env.EXPO_PUBLIC_WEB_API_URL;
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv && Platform.OS !== 'web') return fromEnv;
  // Website: the API runs on port 4000 of the same computer that served this page, so a phone browser
  // that opened http://192.168.1.58:3000 talks to http://192.168.1.58:4000 without any settings.
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.hostname) {
    return `${window.location.protocol === 'https:' ? 'https' : 'http'}://${window.location.hostname}:4000/api/v1`;
  }
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (host) return `http://${host}:4000/api/v1`;
  return 'http://localhost:4000/api/v1';
}

const SESSION_KEY = 'gk.session.v2';

/** The current token pair. Access token lives 15 min; the refresh token (30 days) rotates on every use. */
let tokens: TokenPair | null = null;
let unauthorizedHandler: (() => void) | null = null;

export const session = {
  async load(): Promise<TokenPair | null> {
    const raw = await tokenStorage.get(SESSION_KEY);
    try {
      tokens = raw ? (JSON.parse(raw) as TokenPair) : null;
    } catch {
      tokens = null;
    }
    return tokens;
  },
  async save(pair: TokenPair) {
    tokens = {
      accessToken: pair.accessToken,
      accessTokenExpiresAt: pair.accessTokenExpiresAt,
      refreshToken: pair.refreshToken,
      refreshTokenExpiresAt: pair.refreshTokenExpiresAt,
    };
    await tokenStorage.set(SESSION_KEY, JSON.stringify(tokens));
  },
  async clear() {
    tokens = null;
    await tokenStorage.remove(SESSION_KEY);
  },
  refreshToken: () => tokens?.refreshToken ?? null,
};

/** Who the stored sign-in belongs to (the user id inside its access token). Website only: another tab may have changed it. */
function storedAccountId(): string | null {
  try {
    const pair = JSON.parse(globalThis.localStorage.getItem(SESSION_KEY) ?? 'null') as TokenPair | null;
    const body = pair?.accessToken.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/');
    return body ? ((JSON.parse(atob(body)) as { sub?: string }).sub ?? null) : null;
  } catch {
    return null;
  }
}

/**
 * Tabs share one stored sign-in. When another tab signs out, or signs in as someone else, `onChange` runs so this tab
 * does not keep showing the old account. Returns the function that stops listening.
 */
export function watchOtherTabs(userId: string, onChange: () => void): () => void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return () => undefined;
  const check = (e: StorageEvent) => {
    if (e.key !== null && e.key !== SESSION_KEY) return;
    if (storedAccountId() !== userId) onChange();
    else void session.load(); // same account, newer tokens
  };
  window.addEventListener('storage', check);
  return () => window.removeEventListener('storage', check);
}

export const onApiUnauthorized = (fn: () => void) => {
  unauthorizedHandler = fn;
};

/** Current access token (for the live-tracking socket). */
export const accessToken = () => tokens?.accessToken ?? null;

/** Website: tabs share one sign-in, so only one tab may swap the refresh token at a time. */
const oneTabAtATime = <T>(fn: () => Promise<T>): Promise<T> => {
  const locks = Platform.OS === 'web' ? globalThis.navigator?.locks : undefined;
  return locks ? (locks.request('gk.session.refresh', fn) as Promise<T>) : fn();
};

/**
 * Exchange the refresh token for a new pair now (also used when the socket says "TOKEN_EXPIRED").
 * Resolves false only when the sign-in is really over. Throws when the server could not be reached, so a bad
 * connection never signs anyone out.
 */
let refreshing: Promise<boolean> | null = null;
export function refreshAccessToken(): Promise<boolean> {
  if (!refreshing) {
    refreshing = oneTabAtATime(async () => {
      const mine = tokens?.refreshToken;
      // Another tab may have swapped the token (or signed out) since this tab last looked. Using the old one again
      // would look like a stolen token to the server, which then signs out every tab.
      if (!tokens || Platform.OS === 'web') await session.load();
      const current = tokens as TokenPair | null;
      if (!current) return false;
      if (mine && current.refreshToken !== mine && Date.parse(current.accessTokenExpiresAt) > Date.now() + 30_000) return true;
      try {
        await session.save(await api.auth.refresh(current.refreshToken));
        return true;
      } catch (e) {
        if (e instanceof ApiError && e.isRefusal) return false;
        throw e;
      }
    }).finally(() => (refreshing = null));
  }
  return refreshing;
}

export const api = createApiClient({
  baseUrl: resolveBaseUrl(),
  getToken: () => tokens?.accessToken ?? null,
  // On a 401 the client calls this once, then retries the request with the new access token.
  refreshSession: refreshAccessToken,
  onUnauthorized: () => unauthorizedHandler?.(),
});

/** API origin without /api/v1, e.g. http://192.168.1.58:4000 (Socket.IO lives at /socket.io there). */
export const apiOrigin = () => api.baseUrl.replace(/\/api\/v1$/, '');
