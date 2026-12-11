import type { AuthSession, Me, User } from '@goodskart/shared-types';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, onApiUnauthorized, session } from './api';
import { closeTrackingSocket } from './live';
import { stopSharing } from './trip-location';

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthContextValue {
  status: Status;
  user: User | null;
  /** True when the signed-in user still has to pick a role or create their profile. */
  needsOnboarding: boolean;
  signIn: (session: AuthSession) => Promise<void>;
  signOut: () => Promise<void>;
  setUser: (u: User) => void;
  /** Re-read the signed-in user from the API (after onboarding, profile edits, KYC changes). */
  reload: () => Promise<Me | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** A user still onboarding has no persona role yet, or no profile for that role. */
export const meNeedsOnboarding = (me: Me) =>
  !me.role || (me.role === 'DRIVER' ? !me.driverProfile : !me.supplierProfile);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  const clearLocal = useCallback(async () => {
    await stopSharing().catch(() => undefined);
    closeTrackingSocket();
    await session.clear();
    setUser(null);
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
  // An expired access token is refreshed automatically by the API client.
  useEffect(() => {
    onApiUnauthorized(() => void clearLocal());
    (async () => {
      const stored = await session.load();
      if (!stored) return setStatus('signedOut');
      try {
        const me = await api.me.get();
        setUser(me);
        setNeedsOnboarding(meNeedsOnboarding(me));
        setStatus('signedIn');
      } catch {
        await clearLocal();
      }
    })();
  }, [clearLocal]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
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
    [status, user, needsOnboarding, signOut, reload],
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
