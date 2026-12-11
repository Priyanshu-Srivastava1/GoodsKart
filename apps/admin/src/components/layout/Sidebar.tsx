'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Logo } from './Logo';
import { navItems } from './nav';

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="mt-10">
      <p className="px-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/40">Workspace</p>
      <ul className="mt-3 space-y-1.5">
        {navItems.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={href}>
              <Link
                href={href}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex h-12 items-center gap-3 rounded-xl px-3.5 text-[15px] font-medium transition-colors',
                  active ? 'bg-primary text-white shadow-[0_8px_24px_-10px_rgb(30_94_255/0.9)]' : 'text-white/65 hover:bg-white/5 hover:text-white',
                )}>
                <Icon className="size-[18px]" aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Footer() {
  return (
    <div className="mt-auto rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <p className="text-sm font-semibold text-white">India operations</p>
      <p className="mt-0.5 text-xs text-white/50">All states · INR</p>
    </div>
  );
}

export function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-screen w-[264px] shrink-0 flex-col bg-navy px-5 py-7 lg:flex">
      <Logo inverse />
      <NavLinks />
      <Footer />
    </aside>
  );
}

export function MobileSidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
      <button className="absolute inset-0 bg-navy/40" aria-label="Close menu" onClick={onClose} />
      <aside className="relative flex h-full w-[280px] flex-col bg-navy px-5 py-7">
        <div className="flex items-center justify-between">
          <Logo inverse />
          <button onClick={onClose} aria-label="Close menu" className="grid size-9 place-items-center rounded-lg text-white/70 hover:bg-white/10">
            <X className="size-5" />
          </button>
        </div>
        <NavLinks onNavigate={onClose} />
        <Footer />
      </aside>
    </div>
  );
}
