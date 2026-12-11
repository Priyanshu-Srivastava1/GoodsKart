import { initials } from '@goodskart/shared-types';
import { cn } from '@/lib/cn';

export function Avatar({ name, className }: { name: string | null | undefined; className?: string }) {
  return (
    <span className={cn('grid size-10 shrink-0 place-items-center rounded-xl bg-navy text-sm font-semibold text-white', className)}>
      {initials(name)}
    </span>
  );
}
