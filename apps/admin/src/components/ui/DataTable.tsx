'use client';

import { useRouter } from 'next/navigation';
import { cn } from '@/lib/cn';
import { Skeleton, EmptyState, ErrorState } from './States';
import type { LucideIcon } from 'lucide-react';

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => React.ReactNode;
  className?: string;
  /** Hide on small screens to keep the table readable on tablets. */
  hideBelow?: 'md' | 'lg' | 'xl';
}

/** Tighter on laptops so every column fits next to the sidebar; roomy on big screens. */
const cellX = 'px-2 xl:px-3 first:pl-6 last:pr-6 2xl:px-6';
const hide = { md: 'hidden md:table-cell', lg: 'hidden lg:table-cell', xl: 'hidden xl:table-cell' };

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading,
  error,
  onRetry,
  empty,
  skeletonRows = 6,
  rowHref,
}: {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (r: T) => string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  empty: { icon?: LucideIcon; title: string; message: string };
  skeletonRows?: number;
  /** Makes each row open a detail page. */
  rowHref?: (r: T) => string;
}) {
  const router = useRouter();
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (!loading && rows && rows.length === 0) return <EmptyState {...empty} />;
  return (
    <>
      {/* Phones: each row becomes a card (first column as the title, the rest as label / value). */}
      <ul className="divide-y divide-line border-t border-line md:hidden">
        {loading
          ? Array.from({ length: Math.min(skeletonRows, 4) }).map((_, i) => (
              <li key={i} className="space-y-2 px-5 py-4">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-4 w-full" />
              </li>
            ))
          : rows?.map((r) => {
              const [first, ...rest] = columns;
              return (
                <li
                  key={rowKey(r)}
                  className={cn('space-y-3 px-5 py-4', rowHref && 'cursor-pointer active:bg-canvas')}
                  onClick={rowHref ? () => router.push(rowHref(r)) : undefined}>
                  {first ? <div className="text-[15px]">{first.cell(r)}</div> : null}
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
                    {rest.map((c) => (
                      <div key={c.key} className="min-w-0">
                        {c.header ? <dt className="text-[11px] font-semibold uppercase tracking-wide text-subtle">{c.header}</dt> : null}
                        <dd className="mt-0.5 min-w-0 break-words [&_*]:flex-wrap [&_*]:!whitespace-normal">{c.cell(r)}</dd>
                      </div>
                    ))}
                  </dl>
                </li>
              );
            })}
      </ul>
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-y border-line bg-canvas/60 text-xs font-semibold uppercase tracking-wide text-subtle">
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cn(cellX, 'py-3 font-semibold', c.hideBelow && hide[c.hideBelow], c.className)}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {loading
            ? Array.from({ length: skeletonRows }).map((_, i) => (
                <tr key={i}>
                  {columns.map((c) => (
                    <td key={c.key} className={cn(cellX, 'py-4', c.hideBelow && hide[c.hideBelow])}>
                      <Skeleton className="h-4 w-full max-w-[140px]" />
                    </td>
                  ))}
                </tr>
              ))
            : rows?.map((r) => (
                <tr
                  key={rowKey(r)}
                  className={cn('transition-colors hover:bg-canvas/70', rowHref && 'cursor-pointer')}
                  onClick={rowHref ? () => router.push(rowHref(r)) : undefined}>
                  {columns.map((c) => (
                    <td key={c.key} className={cn(cellX, 'py-4 align-middle', c.hideBelow && hide[c.hideBelow], c.className)}>
                      {c.cell(r)}
                    </td>
                  ))}
                </tr>
              ))}
        </tbody>
      </table>
    </div>
    </>
  );
}
