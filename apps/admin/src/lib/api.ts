import { createApiClient } from '@goodskart/api-client';
import type { TokenPair } from '@goodskart/shared-types';

const SESSION_KEY = 'gk.admin.session.v2';

/** Admin token pair in localStorage. The access token lasts 15 min and is refreshed automatically. */
export const adminSession = {
  get(): TokenPair | null {
    if (typeof window === 'undefined') return null;
    try {
      return JSON.parse(window.localStorage.getItem(SESSION_KEY) ?? 'null') as TokenPair | null;
    } catch {
      return null;
    }
  },
  set(p: TokenPair) {
    const { accessToken, accessTokenExpiresAt, refreshToken, refreshTokenExpiresAt } = p;
    window.localStorage.setItem(SESSION_KEY, JSON.stringify({ accessToken, accessTokenExpiresAt, refreshToken, refreshTokenExpiresAt }));
  },
  clear: () => window.localStorage.removeItem(SESSION_KEY),
};

let unauthorized: (() => void) | null = null;
export const onUnauthorized = (fn: () => void) => {
  unauthorized = fn;
};

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

/** Typed client for the NestJS API. Set NEXT_PUBLIC_API_URL in apps/admin/.env.local. */
export const api = createApiClient({
  baseUrl: API_URL,
  getToken: () => adminSession.get()?.accessToken ?? null,
  refreshSession: async () => {
    const refreshToken = adminSession.get()?.refreshToken;
    if (!refreshToken) return false;
    try {
      adminSession.set(await api.auth.refresh(refreshToken));
      return true;
    } catch {
      return false;
    }
  },
  onUnauthorized: () => unauthorized?.(),
});

/** Download a protected file (KYC document) with the bearer token and return a blob: URL for viewing. */
export async function fetchProtectedFile(path: string): Promise<string> {
  const go = () => fetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${adminSession.get()?.accessToken ?? ''}` } });
  let res = await go();
  if (res.status === 401) {
    const refreshToken = adminSession.get()?.refreshToken;
    if (refreshToken) {
      adminSession.set(await api.auth.refresh(refreshToken));
      res = await go();
    }
  }
  if (!res.ok) throw new Error(res.status === 404 ? 'File not found' : `Could not open the file (${res.status})`);
  return URL.createObjectURL(await res.blob());
}
