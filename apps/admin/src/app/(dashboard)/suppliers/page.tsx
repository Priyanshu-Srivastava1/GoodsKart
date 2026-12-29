'use client';

import { formatIndianPhone, KycStatus, kycStatusLabel, type SupplierProfile } from '@goodskart/shared-types';
import { Building2 } from 'lucide-react';
import { useState } from 'react';
import { formatDate, KycBadge } from '@/components/bookings';
import { Card, DataTable, FilterSelect, PageHeader, Pagination, SearchInput, type Column } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi, useDebounced } from '@/lib/use-api';

const PAGE_SIZE = 10;
const kycOptions = Object.values(KycStatus).map((v) => ({ value: v, label: kycStatusLabel[v] }));

const columns: Column<SupplierProfile>[] = [
  {
    key: 'business',
    header: 'Business',
    cell: (s) => (
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
          <Building2 className="size-[18px]" />
        </span>
        <div className="min-w-0">
          <p className="truncate font-semibold">{s.businessName}</p>
          <p className="text-xs text-muted">{s.contactName}</p>
        </div>
      </div>
    ),
  },
  { key: 'phone', header: 'Phone', hideBelow: 'md', cell: (s) => <span className="whitespace-nowrap">{formatIndianPhone(s.phone)}</span> },
  {
    key: 'gstin',
    header: 'GSTIN',
    hideBelow: 'xl',
    cell: (s) => (s.gstin ? <span className="font-mono text-[13px]">{s.gstin}</span> : <span className="text-subtle">Not added</span>),
  },
  { key: 'city', header: 'Location', cell: (s) => <span>{[s.city, s.state].filter(Boolean).join(', ') || <span className="text-subtle">Not added</span>}</span> },
  { key: 'bookings', header: 'Bookings', className: 'text-right', cell: (s) => <span className="font-semibold tabular-nums">{s.totalBookings}</span> },
  { key: 'joined', header: 'Joined', hideBelow: 'xl', cell: (s) => <span className="text-muted">{formatDate(s.createdAt)}</span> },
  { key: 'kyc', header: 'KYC', cell: (s) => <KycBadge status={s.kycStatus} hasProof={s.hasProof} /> },
];

export default function SuppliersPage() {
  const [search, setSearch] = useState('');
  const [kyc, setKyc] = useState<KycStatus | ''>('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search);
  const { data, error, loading, refetch } = useApi(
    () => api.admin.suppliers({ page, pageSize: PAGE_SIZE, search: q || undefined, kycStatus: kyc || undefined }),
    [page, q, kyc],
  );

  return (
    <>
      <PageHeader eyebrow="Shippers" title="Supplier management" subtitle="Businesses that book trucks on Apna Vahaan." />
      <div className="flex flex-col gap-3 sm:flex-row">
        <SearchInput className="flex-1" placeholder="Search business, phone, GSTIN, city…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <FilterSelect label="KYC" value={kyc} options={kycOptions} onChange={(v) => { setKyc(v); setPage(1); }} />
      </div>
      <Card className="overflow-hidden">
        <DataTable
          columns={columns}
          rows={data?.items}
          rowKey={(s) => s.id}
          rowHref={(s) => `/users?id=${s.userId}`}
          loading={loading}
          error={error}
          onRetry={refetch}
          empty={
            q || kyc
              ? { icon: Building2, title: 'No matching suppliers', message: 'Try a different search or clear the KYC filter.' }
              : { icon: Building2, title: 'No suppliers yet', message: 'Suppliers appear here once they register in the Apna Vahaan app.' }
          }
        />
        {data && data.total > 0 ? <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onPage={setPage} /> : null}
      </Card>
    </>
  );
}
