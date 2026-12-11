'use client';

import type { AuthSession, User } from '@goodskart/shared-types';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { adminSession, api, onUnauthorized } from './api';

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthValue {
  status: Status;
  user: User | null;
  signIn: (s: AuthSession) => void;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<User | null>(null);

  const clearLocal = useCallback(() => {
    adminSession.clear();
    setUser(null);
    setStatus('signedOut');
  }, []);

  // Restore: ask the API who the stored token belongs to (refreshing it if needed). Only ADMIN may stay in.
  useEffect(() => {
    onUnauthorized(clearLocal);
    if (!adminSession.get()) return setStatus('signedOut');
    api.me
      .get()
      .then((me) => {
        if (!me.roles.includes('ADMIN')) return clearLocal();
        setUser(me);
        setStatus('signedIn');
      })
      .catch(clearLocal);
  }, [clearLocal]);

  const value = useMemo<AuthValue>(
    () => ({
      status,
      user,
      signIn: (s) => {
        adminSession.set(s);
        setUser(s.user);
        setStatus('signedIn');
      },
      signOut: async () => {
        const refreshToken = adminSession.get()?.refreshToken;
        if (refreshToken) await api.auth.logout(refreshToken).catch(() => undefined);
        clearLocal();
      },
    }),
    [status, user, clearLocal],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
