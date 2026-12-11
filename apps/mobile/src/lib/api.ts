import { createApiClient } from '@goodskart/api-client';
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

export const onApiUnauthorized = (fn: () => void) => {
  unauthorizedHandler = fn;
};

/** Current access token (for the live-tracking socket). */
export const accessToken = () => tokens?.accessToken ?? null;

/** Exchange the refresh token for a new pair now (socket reconnects after "TOKEN_EXPIRED"). */
let refreshing: Promise<boolean> | null = null;
export function refreshAccessToken(): Promise<boolean> {
  if (!refreshing) {
    refreshing = (async () => {
      if (!tokens) await session.load();
      const refreshToken = tokens?.refreshToken;
      if (!refreshToken) return false;
      try {
        await session.save(await api.auth.refresh(refreshToken));
        return true;
      } catch {
        return false;
      }
    })().finally(() => (refreshing = null));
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
