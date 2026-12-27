import { ApiError, createApiClient } from '@goodskart/api-client';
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

/** Who the stored sign-in belongs to: the user id inside its access token. */
function storedAccountId(): string | null {
  try {
    const body = adminSession.get()?.accessToken.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/');
    return body ? ((JSON.parse(atob(body)) as { sub?: string }).sub ?? null) : null;
  } catch {
    return null;
  }
}

/** Runs `onChange` when another tab signs out, or signs in as someone else. Returns the function that stops listening. */
export function watchOtherTabs(userId: string, onChange: () => void): () => void {
  const check = (e: StorageEvent) => {
    if ((e.key === null || e.key === SESSION_KEY) && storedAccountId() !== userId) onChange();
  };
  window.addEventListener('storage', check);
  return () => window.removeEventListener('storage', check);
}

let unauthorized: (() => void) | null = null;
export const onUnauthorized = (fn: () => void) => {
  unauthorized = fn;
};

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

let refreshing: Promise<boolean> | null = null;

/**
 * Swap the refresh token for a new pair. Tabs share one sign-in, so one tab does it at a time and the others use its
 * result. Resolves false only when the sign-in is really over; throws when the server can't be reached.
 */
function refreshSession(): Promise<boolean> {
  const run = async (mine: string | undefined) => {
    const current = adminSession.get()?.refreshToken;
    if (!current) return false;
    if (current !== mine) return true; // another tab just did it
    try {
      adminSession.set(await api.auth.refresh(current));
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.isRefusal) return false;
      throw e;
    }
  };
  refreshing ??= (async () => {
    const mine = adminSession.get()?.refreshToken;
    return navigator.locks ? ((await navigator.locks.request('gk.admin.refresh', () => run(mine))) as boolean) : run(mine);
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/** Typed client for the NestJS API. Set NEXT_PUBLIC_API_URL in apps/admin/.env.local. */
export const api = createApiClient({
  baseUrl: API_URL,
  getToken: () => adminSession.get()?.accessToken ?? null,
  refreshSession,
  onUnauthorized: () => unauthorized?.(),
});

/** Download a protected file (KYC document) with the bearer token and return a blob: URL for viewing. */
export async function fetchProtectedFile(path: string): Promise<string> {
  const go = () => fetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${adminSession.get()?.accessToken ?? ''}` } });
  let res = await go();
  if (res.status === 401 && (await refreshSession())) res = await go();
  if (!res.ok) throw new Error(res.status === 404 ? 'File not found' : `Could not open the file (${res.status})`);
  return URL.createObjectURL(await res.blob());
}
