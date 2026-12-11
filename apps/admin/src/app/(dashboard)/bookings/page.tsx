'use client';

import { bookingStatusLabel, BookingStatus } from '@goodskart/shared-types';
import { Package } from 'lucide-react';
import { useState } from 'react';
import { bookingColumns } from '@/components/bookings';
import { Card, DataTable, FilterSelect, PageHeader, Pagination, SearchInput } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi, useDebounced } from '@/lib/use-api';

const PAGE_SIZE = 10;
const statusOptions = Object.values(BookingStatus).map((v) => ({ value: v, label: bookingStatusLabel[v] }));

export default function BookingsPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<BookingStatus | ''>('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search);
  const { data, error, loading, refetch } = useApi(
    () => api.admin.bookings({ page, pageSize: PAGE_SIZE, search: q || undefined, status: status || undefined }),
    [page, q, status],
  );

  return (
    <>
      <PageHeader eyebrow="Bookings" title="All bookings" subtitle="Search by booking ID, city, supplier or driver." />
      <div className="flex flex-col gap-3 sm:flex-row">
        <SearchInput
          className="flex-1"
          placeholder="Search GK-10421, Pune, supplier…"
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
          columns={bookingColumns}
          rows={data?.items}
          rowKey={(b) => b.id}
          loading={loading}
          error={error}
          onRetry={refetch}
          empty={
            q || status
              ? { icon: Package, title: 'No matching bookings', message: 'Try a different search or clear the status filter.' }
              : { icon: Package, title: 'No bookings yet', message: 'Bookings appear here as soon as suppliers start posting loads.' }
          }
        />
        {data && data.total > 0 ? <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onPage={setPage} /> : null}
      </Card>
    </>
  );
}
