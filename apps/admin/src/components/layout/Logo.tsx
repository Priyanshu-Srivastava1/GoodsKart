import { Truck } from 'lucide-react';

export function Logo({ inverse }: { inverse?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-11 place-items-center rounded-xl bg-primary text-white shadow-[0_8px_24px_-6px_rgb(30_94_255/0.7)]">
        <Truck className="size-5" aria-hidden />
      </span>
      <span className="leading-tight">
        <span className={`block text-lg font-bold tracking-tight ${inverse ? 'text-white' : 'text-ink'}`}>
          Apna <span className={inverse ? 'text-[#7EA2FF]' : 'text-primary'}>Vahaan</span>
        </span>
        <span className={`block text-[10px] font-semibold uppercase tracking-[0.18em] ${inverse ? 'text-white/50' : 'text-muted'}`}>
          Admin console
        </span>
      </span>
    </div>
  );
}
