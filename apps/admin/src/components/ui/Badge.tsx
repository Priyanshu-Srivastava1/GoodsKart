import { cn } from '@/lib/cn';

export type Tone = 'blue' | 'green' | 'amber' | 'red' | 'violet' | 'sky' | 'gray';

const tones: Record<Tone, string> = {
  blue: 'bg-primary-soft text-primary',
  green: 'bg-success-soft text-success',
  amber: 'bg-warning-soft text-warning',
  red: 'bg-danger-soft text-danger',
  violet: 'bg-violet-soft text-violet',
  sky: 'bg-info-soft text-info',
  gray: 'bg-canvas text-muted',
};

export function Badge({ tone = 'blue', dot, children }: { tone?: Tone; dot?: boolean; children: React.ReactNode }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium', tones[tone])}>
      {dot ? <span className="size-1.5 rounded-full bg-current" aria-hidden /> : null}
      {children}
    </span>
  );
}

export const iconTile: Record<Tone, string> = {
  blue: 'bg-primary-soft text-primary',
  green: 'bg-success-soft text-success',
  amber: 'bg-warning-soft text-warning',
  red: 'bg-danger-soft text-danger',
  violet: 'bg-violet-soft text-violet',
  sky: 'bg-info-soft text-info',
  gray: 'bg-canvas text-muted',
};
