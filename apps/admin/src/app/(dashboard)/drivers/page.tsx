'use client';

import { formatIndianPhone, KycStatus, kycStatusLabel, truckTypeLabel, type DriverProfile } from '@goodskart/shared-types';
import { Star, Truck } from 'lucide-react';
import { useState } from 'react';
import { formatDate, KycBadge } from '@/components/bookings';
import { Avatar, Badge, Card, DataTable, FilterSelect, PageHeader, Pagination, SearchInput, type Column } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi, useDebounced } from '@/lib/use-api';

const PAGE_SIZE = 10;
const kycOptions = Object.values(KycStatus).map((v) => ({ value: v, label: kycStatusLabel[v] }));

const columns: Column<DriverProfile>[] = [
  {
    key: 'name',
    header: 'Driver',
    cell: (d) => (
      <div className="flex items-center gap-3">
        <Avatar name={d.name} />
        <div className="min-w-0">
          <p className="truncate font-semibold">{d.name}</p>
          <p className="text-xs text-muted">{formatIndianPhone(d.phone)}</p>
        </div>
      </div>
    ),
  },
  {
    key: 'vehicle',
    header: 'Vehicle',
    cell: (d) => (
      <div>
        {d.primaryVehicle ? (
          <>
            <p className="font-mono text-[13px] font-semibold tracking-wide">{d.primaryVehicle.registrationNumber}</p>
            <p className="text-xs text-muted">
              {truckTypeLabel[d.primaryVehicle.truckType]} · {d.primaryVehicle.capacityTonnes} T
              {d.vehicleCount > 1 ? ` · +${d.vehicleCount - 1} more` : ''}
            </p>
          </>
        ) : (
          <p className="text-xs text-muted">No truck added</p>
        )}
      </div>
    ),
  },
  { key: 'base', header: 'Base', hideBelow: 'lg', cell: (d) => <span>{d.city}, {d.state}</span> },
  {
    key: 'trips',
    header: 'Trips',
    hideBelow: 'md',
    cell: (d) => (
      <div className="flex items-center gap-3 tabular-nums">
        <span>{d.completedTrips}</span>
        {d.rating ? (
          <span className="inline-flex items-center gap-1 text-xs text-muted">
            <Star className="size-3.5 fill-warning text-warning" /> {d.rating.toFixed(1)}
          </span>
        ) : null}
      </div>
    ),
  },
  { key: 'joined', header: 'Joined', hideBelow: 'xl', cell: (d) => <span className="text-muted">{formatDate(d.createdAt)}</span> },
  { key: 'kyc', header: 'KYC', cell: (d) => <KycBadge status={d.kycStatus} hasProof={d.hasProof} /> },
  {
    key: 'online',
    header: 'Status',
    cell: (d) => (d.isOnline ? <Badge tone="green" dot>Online</Badge> : <Badge tone="gray" dot>Offline</Badge>),
  },
];

export default function DriversPage() {
  const [search, setSearch] = useState('');
  const [kyc, setKyc] = useState<KycStatus | ''>('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search);
  const { data, error, loading, refetch } = useApi(
    () => api.admin.drivers({ page, pageSize: PAGE_SIZE, search: q || undefined, kycStatus: kyc || undefined }),
    [page, q, kyc],
  );

  return (
    <>
      <PageHeader eyebrow="Fleet" title="Driver management" subtitle="Verify documents, track availability and performance." />
      <div className="flex flex-col gap-3 sm:flex-row">
        <SearchInput className="flex-1" placeholder="Search name, phone, vehicle number, city…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <FilterSelect label="KYC" value={kyc} options={kycOptions} onChange={(v) => { setKyc(v); setPage(1); }} />
      </div>
      <Card className="overflow-hidden">
        <DataTable
          columns={columns}
          rows={data?.items}
          rowKey={(d) => d.id}
          rowHref={(d) => `/users?id=${d.userId}`}
          loading={loading}
          error={error}
          onRetry={refetch}
          empty={
            q || kyc
              ? { icon: Truck, title: 'No matching drivers', message: 'Try a different search or clear the KYC filter.' }
              : { icon: Truck, title: 'No drivers yet', message: 'Drivers appear here once they sign up in the Apna Vahaan app and add their truck.' }
          }
        />
        {data && data.total > 0 ? <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onPage={setPage} /> : null}
      </Card>
    </>
  );
}
