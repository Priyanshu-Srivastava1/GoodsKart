import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatNumberIN } from '@goodskart/shared-types';

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  return (
    <div className="flex items-center justify-between gap-4 border-t border-line px-6 py-4 text-sm text-muted">
      <span>
        {formatNumberIN(from)}–{formatNumberIN(to)} of {formatNumberIN(total)}
      </span>
      <div className="flex items-center gap-2">
        <button
          className="grid size-9 place-items-center rounded-lg border border-line bg-surface hover:bg-canvas disabled:opacity-40"
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
          aria-label="Previous page">
          <ChevronLeft className="size-4" />
        </button>
        <span className="tabular-nums">
          {page} / {pages}
        </span>
        <button
          className="grid size-9 place-items-center rounded-lg border border-line bg-surface hover:bg-canvas disabled:opacity-40"
          onClick={() => onPage(page + 1)}
          disabled={page >= pages}
          aria-label="Next page">
          <ChevronRight className="size-4" />
        </button>
      </div>
    </div>
  );
}
