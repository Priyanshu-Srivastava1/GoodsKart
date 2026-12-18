'use client';

import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { MobileSidebar, Sidebar } from '@/components/layout/Sidebar';
import { Topbar } from '@/components/layout/Topbar';
import { useAuth } from '@/lib/auth';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { status, waiting } = useAuth();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (status === 'signedOut') router.replace('/login');
  }, [status, router]);

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <MobileSidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onMenu={() => setMenuOpen(true)} />
        <main className="mx-auto w-full max-w-[1400px] flex-1 space-y-6 px-4 py-6 sm:px-8 sm:py-8">{children}</main>
      </div>
      {/* Always render {children} (Next 16 instant-navigation validation needs the segment);
          cover it until the session check finishes, then redirect if signed out. */}
      {status !== 'signedIn' ? (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-canvas">
          <Loader2 className="size-6 animate-spin text-primary" aria-label="Loading" />
          {waiting ? <p className="text-sm">Can’t reach the server. Still trying…</p> : null}
        </div>
      ) : null}
    </div>
  );
}
