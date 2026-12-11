import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Card } from './Card';
import { Badge, iconTile, type Tone } from './Badge';
import { Skeleton } from './States';

export function StatCard({
  icon: Icon,
  tone = 'blue',
  value,
  label,
  note,
  loading,
}: {
  icon: LucideIcon;
  tone?: Tone;
  value: string;
  label: string;
  note?: string;
  loading?: boolean;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        <span className={cn('grid size-11 place-items-center rounded-xl', iconTile[tone])}>
          <Icon className="size-5" aria-hidden />
        </span>
        {note && !loading ? <Badge tone="green">{note}</Badge> : null}
      </div>
      <div className="mt-5">
        {loading ? <Skeleton className="h-8 w-24" /> : <p className="text-3xl font-bold tracking-tight tabular-nums">{value}</p>}
        <p className="mt-1 text-sm text-muted">{label}</p>
      </div>
    </Card>
  );
}
