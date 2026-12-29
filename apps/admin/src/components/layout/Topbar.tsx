'use client';

import { LogOut, Menu } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { useNow } from '@/lib/use-now';
import { Avatar } from '../ui';
import { navItems } from './nav';

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, signOut } = useAuth();
  const current = navItems.find((n) => pathname.startsWith(n.href));
  const now = useNow();
  const today = now?.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur sm:h-[84px] sm:gap-4 sm:px-8">
      <button onClick={onMenu} className="grid size-10 place-items-center rounded-xl border border-line lg:hidden" aria-label="Open menu">
        <Menu className="size-5" />
      </button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-lg font-bold tracking-tight sm:text-xl">{current?.label ?? 'Apna Vahaan'}</p>
        <p className="hidden truncate text-sm text-muted sm:block">
          {today ? `${today} · ` : ''}
          {current?.subtitle}
        </p>
      </div>
      <div className="hidden items-center gap-3 sm:flex">
        <Avatar name={user?.name} className="bg-primary" />
        <div className="hidden leading-tight xl:block">
          <p className="text-sm font-semibold">{user?.name}</p>
          <p className="text-xs text-muted">{user?.email}</p>
        </div>
      </div>
      <button
        onClick={async () => {
          await signOut();
          router.replace('/login');
        }}
        className="grid size-11 place-items-center rounded-xl border border-line bg-surface text-muted hover:bg-canvas hover:text-ink"
        aria-label="Sign out"
        title="Sign out">
        <LogOut className="size-[18px]" />
      </button>
    </header>
  );
}
