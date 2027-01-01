import { ApiError } from '@goodskart/api-client';
import type { AuthSession, Me, User } from '@goodskart/shared-types';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, onApiUnauthorized, session, watchOtherTabs } from './api';
import { closeTrackingSocket } from './live';
import { stopSharing } from './trip-location';

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthContextValue {
  status: Status;
  /** Signed in before, but the server can't be reached yet: status stays 'loading' and the app keeps trying. */
  waiting: boolean;
  user: User | null;
  /** True when the signed-in user still has to pick a role or create their profile. */
  needsOnboarding: boolean;
  signIn: (session: AuthSession) => Promise<void>;
  signOut: () => Promise<void>;
  setUser: (u: User) => void;
  /** Re-read the signed-in user from the API (after onboarding, profile edits, KYC changes). */
  reload: () => Promise<Me | null>;
}

/** Pauses between tries while the server can't be reached at launch; the last one repeats. A server restart takes about a minute. */
const RETRY_MS = [2_000, 3_000, 5_000];
/** A restarting server can leave a request hanging: say so after this long instead of only when the request gives up. */
const SLOW_MS = 5_000;

const AuthContext = createContext<AuthContextValue | null>(null);

/** A user still onboarding has no persona role yet, or no profile for that role. */
export const meNeedsOnboarding = (me: Me) =>
  !me.role || (me.role === 'DRIVER' ? !me.driverProfile : !me.supplierProfile);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [waiting, setWaiting] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  const clearLocal = useCallback(async () => {
    await stopSharing().catch(() => undefined);
    closeTrackingSocket();
    await session.clear();
    setUser(null);
    setWaiting(false);
    setStatus('signedOut');
  }, []);

  const signOut = useCallback(async () => {
    const refreshToken = session.refreshToken();
    // Revoke on the server too; sign out locally even if the network is down.
    if (refreshToken) await api.auth.logout(refreshToken).catch(() => undefined);
    await clearLocal();
  }, [clearLocal]);

  const reload = useCallback(async () => {
    try {
      const me = await api.me.get();
      setUser(me);
      setNeedsOnboarding(meNeedsOnboarding(me));
      return me;
    } catch {
      return null;
    }
  }, []);

  // Restore on launch: load the stored token pair, then ask the API who we are.
  // An expired access token is refreshed automatically by the API client. Only a refusal from the server signs the
  // user out; with no network or a sleeping server the sign-in is kept and we try again.
  useEffect(() => {
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    onApiUnauthorized(() => void clearLocal());
    const restore = async (attempt: number): Promise<void> => {
      const stored = await session.load();
      if (!stored) return setStatus('signedOut');
      const slow = setTimeout(() => !gone && setWaiting(true), SLOW_MS);
      try {
        const me = await api.me.get();
        if (gone) return;
        setUser(me);
        setNeedsOnboarding(meNeedsOnboarding(me));
        setWaiting(false);
        setStatus('signedIn');
      } catch (e) {
        if (gone) return;
        if (e instanceof ApiError && e.isRefusal) return clearLocal();
        setWaiting(true);
        timer = setTimeout(() => void restore(attempt + 1), RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)]);
      } finally {
        clearTimeout(slow);
      }
    };
    void restore(0);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [clearLocal]);

  // Start again from the home page with whatever sign-in is stored now.
  const userId = user?.id;
  useEffect(() => (userId ? watchOtherTabs(userId, () => window.location.replace('/')) : undefined), [userId]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      waiting,
      user,
      needsOnboarding,
      signIn: async (s) => {
        await session.save(s);
        setUser(s.user);
        setNeedsOnboarding(s.needsOnboarding);
        setStatus('signedIn');
      },
      signOut,
      setUser,
      reload,
    }),
    [status, waiting, user, needsOnboarding, signOut, reload],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** Where a signed-in user belongs right now. */
export function homeRouteFor(user: User | null, needsOnboarding: boolean) {
  if (!user) return '/welcome' as const;
  if (!user.role) return '/role' as const;
  if (needsOnboarding) return user.role === 'DRIVER' ? ('/onboarding/driver' as const) : ('/onboarding/supplier' as const);
  return '/home' as const;
}
