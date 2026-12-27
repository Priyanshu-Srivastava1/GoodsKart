'use client';

import { ApiError } from '@goodskart/api-client';
import type { AuthSession, User } from '@goodskart/shared-types';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { adminSession, api, onUnauthorized, watchOtherTabs } from './api';

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthValue {
  status: Status;
  /** The server can't be reached yet: status stays 'loading' and the page keeps trying. */
  waiting: boolean;
  user: User | null;
  signIn: (s: AuthSession) => void;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [waiting, setWaiting] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  const clearLocal = useCallback(() => {
    adminSession.clear();
    setUser(null);
    setWaiting(false);
    setStatus('signedOut');
  }, []);

  // Restore: ask the API who the stored token belongs to (refreshing it if needed). Only ADMIN may stay in.
  // With no network or a sleeping server the sign-in is kept and we try again; only a refusal signs out.
  useEffect(() => {
    onUnauthorized(clearLocal);
    if (!adminSession.get()) return setStatus('signedOut');
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const restore = (attempt: number) => {
      api.me
        .get()
        .then((me) => {
          if (gone) return;
          if (!me.roles.includes('ADMIN')) return clearLocal();
          setUser(me);
          setWaiting(false);
          setStatus('signedIn');
        })
        .catch((e) => {
          if (gone) return;
          if (e instanceof ApiError && e.isRefusal) return clearLocal();
          setWaiting(true);
          timer = setTimeout(() => restore(attempt + 1), Math.min(2_000 * 2 ** attempt, 15_000));
        });
    };
    restore(0);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [clearLocal]);

  // Load the page again with whatever sign-in is stored now, instead of showing the old account.
  const userId = user?.id;
  useEffect(() => (userId ? watchOtherTabs(userId, () => window.location.reload()) : undefined), [userId]);

  const value = useMemo<AuthValue>(
    () => ({
      status,
      waiting,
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
    [status, waiting, user, clearLocal],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
