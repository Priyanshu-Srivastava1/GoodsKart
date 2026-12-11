'use client';

import { loadStatusLabel, LoadStatus } from '@goodskart/shared-types';
import { Boxes } from 'lucide-react';
import { useState } from 'react';
import { loadColumns } from '@/components/loads';
import { Card, DataTable, FilterSelect, PageHeader, Pagination, SearchInput } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi, useDebounced } from '@/lib/use-api';

const PAGE_SIZE = 10;
const statusOptions = Object.values(LoadStatus).map((v) => ({ value: v, label: loadStatusLabel[v] }));

export default function LoadsPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<LoadStatus | ''>('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search);
  const { data, error, loading, refetch } = useApi(
    () => api.admin.loads({ page, pageSize: PAGE_SIZE, search: q || undefined, status: status || undefined }),
    [page, q, status],
  );

  return (
    <>
      <PageHeader eyebrow="Marketplace" title="Posted loads" subtitle="Goods suppliers have posted, with their offer and how many drivers responded." />
      <div className="flex flex-col gap-3 sm:flex-row">
        <SearchInput
          className="flex-1"
          placeholder="Search GK-L…, city, category, supplier…"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <FilterSelect label="Status" value={status} options={statusOptions} onChange={(v) => { setStatus(v); setPage(1); }} />
      </div>
      <Card className="overflow-hidden">
        <DataTable
          columns={loadColumns}
          rows={data?.items}
          rowKey={(l) => l.id}
          loading={loading}
          error={error}
          onRetry={refetch}
          empty={
            q || status
              ? { icon: Boxes, title: 'No matching loads', message: 'Try a different search or clear the status filter.' }
              : { icon: Boxes, title: 'No loads posted yet', message: 'Loads appear here when suppliers post goods from the app.' }
          }
        />
        {data && data.total > 0 ? <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onPage={setPage} /> : null}
      </Card>
    </>
  );
}
