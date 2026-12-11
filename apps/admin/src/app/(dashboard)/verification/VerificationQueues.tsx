'use client';

import {
  documentTypeLabel,
  formatIndianPhone,
  registryCheckLabel,
  verificationActionLabel,
  verificationStatusLabel,
  RegistryCheck,
  VerificationAction,
  type DocumentType,
} from '@goodskart/shared-types';
import { FileText, History, Truck } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { formatDate } from '@/components/bookings';
import { Badge, Card, CardHeader, EmptyState, ErrorState, FilterSelect, PageHeader, Pagination, SearchInput, Skeleton } from '@/components/ui';
import { HistoryList, statusTone, VehicleReviewCard, ViewFileButton } from '@/components/verification';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useApi, useDebounced } from '@/lib/use-api';

const PAGE_SIZE = 10;
type Tab = 'pending' | 'approved' | 'rejected' | 'documents' | 'history';
const TABS: { id: Tab; label: string }[] = [
  { id: 'pending', label: 'Pending trucks' },
  { id: 'approved', label: 'Approved trucks' },
  { id: 'rejected', label: 'Rejected trucks' },
  { id: 'documents', label: 'Rejected documents' },
  { id: 'history', label: 'Verification history' },
];

export function VerificationQueues() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = (TABS.find((t) => t.id === params.get('tab'))?.id ?? 'pending') as Tab;
  const setTab = (t: Tab) => router.replace(`${pathname}?tab=${t}`);
  const cfg = useApi(() => api.verification.config());

  return (
    <>
      <PageHeader
        eyebrow="Trust and safety"
        title="Verification"
        subtitle="Approve trucks and licences. Nothing is approved automatically: a matched government record only helps you decide."
        actions={
          cfg.data ? (
            cfg.data.configured ? (
              <Badge tone="green" dot>Record checks on · {cfg.data.providerLabel}</Badge>
            ) : (
              <Badge tone="amber" dot>Record checks off · manual review only</Badge>
            )
          ) : null
        }
      />
      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn('h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors', tab === t.id ? 'bg-navy text-white' : 'bg-surface text-muted ring-1 ring-line hover:text-ink')}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'pending' || tab === 'approved' || tab === 'rejected' ? (
        <TruckQueue key={tab} status={tab === 'pending' ? 'PENDING' : tab === 'approved' ? 'APPROVED' : 'REJECTED'} />
      ) : tab === 'documents' ? (
        <DocumentQueue />
      ) : (
        <HistoryQueue />
      )}
    </>
  );
}

function TruckQueue({ status }: { status: 'PENDING' | 'APPROVED' | 'REJECTED' }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search);
  const { data, error, loading, refetch } = useApi(() => api.admin.vehicleQueue({ status, page, pageSize: PAGE_SIZE, search: q || undefined }), [status, page, q]);
  const title = status === 'PENDING' ? 'Trucks waiting for a decision' : status === 'APPROVED' ? 'Approved trucks' : 'Rejected trucks';
  return (
    <>
      <SearchInput placeholder="Search truck number, driver name or phone…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      <Card className="overflow-hidden">
        <CardHeader title={title} subtitle={status === 'PENDING' ? 'Oldest first. Open the RC, compare with the record, then decide.' : undefined} action={data ? <Badge tone={statusTone[status]}>{data.total}</Badge> : null} />
        {error ? (
          <ErrorState message={error} onRetry={refetch} />
        ) : loading && !data ? (
          <ListSkeleton />
        ) : !data?.items.length ? (
          <EmptyState icon={Truck} title={q ? 'No matching trucks' : status === 'PENDING' ? 'Nothing waiting' : 'None yet'} message={q ? 'Try another search.' : status === 'PENDING' ? 'New trucks appear here when drivers add them.' : 'Trucks appear here after a decision.'} />
        ) : (
          <ul className="divide-y divide-line border-t border-line">
            {data.items.map((r) => (
              <VehicleReviewCard key={r.vehicle.id} row={r} onChanged={refetch} />
            ))}
          </ul>
        )}
        {data && data.total > PAGE_SIZE ? <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onPage={setPage} /> : null}
      </Card>
    </>
  );
}

const DOC_TYPES: DocumentType[] = ['DRIVING_LICENCE', 'VEHICLE_RC', 'VEHICLE_INSURANCE', 'VEHICLE_PERMIT', 'PAN_CARD', 'GST_CERTIFICATE', 'OTHER'];

function DocumentQueue() {
  const [search, setSearch] = useState('');
  const [type, setType] = useState<DocumentType | ''>('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search);
  const { data, error, loading, refetch } = useApi(() => api.admin.documentQueue({ status: 'REJECTED', type: type || undefined, page, pageSize: PAGE_SIZE, search: q || undefined }), [type, page, q]);
  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row">
        <SearchInput className="flex-1" placeholder="Search name, phone, document or truck number…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <FilterSelect label="Type" value={type} options={DOC_TYPES.map((t) => ({ value: t, label: documentTypeLabel[t] }))} onChange={(v) => { setType(v); setPage(1); }} />
      </div>
      <Card className="overflow-hidden">
        <CardHeader title="Rejected documents" subtitle="With the reason the user was given" action={data ? <Badge tone="red">{data.total}</Badge> : null} />
        {error ? (
          <ErrorState message={error} onRetry={refetch} />
        ) : loading && !data ? (
          <ListSkeleton />
        ) : !data?.items.length ? (
          <EmptyState icon={FileText} title="No rejected documents" message="Documents you reject appear here with their reason." />
        ) : (
          <ul className="divide-y divide-line border-t border-line">
            {data.items.map(({ document: d, owner, vehicleNumber, reviewerName }) => (
              <li key={d.id} className="flex flex-wrap items-center gap-4 px-6 py-4 text-sm">
                <FileText className="size-5 text-muted" />
                <div className="min-w-[220px] flex-1">
                  <p className="font-semibold">
                    {documentTypeLabel[d.type]}
                    {vehicleNumber ? <span className="ml-2 font-mono text-xs text-muted">{vehicleNumber}</span> : null}
                  </p>
                  <p className="text-muted">
                    <Link href={`/users?id=${owner.userId}`} className="font-semibold text-primary hover:underline">{owner.name || 'Unnamed'}</Link>
                    {owner.phone ? ` · ${formatIndianPhone(owner.phone)}` : ''} · uploaded {formatDate(d.createdAt)}
                  </p>
                  <p className="mt-1 text-danger">Reason: {d.reviewNote ?? '—'}</p>
                  <p className="text-xs text-subtle">
                    {verificationStatusLabel[d.status]}{reviewerName ? ` by ${reviewerName}` : ''}{d.reviewedAt ? ` on ${formatDate(d.reviewedAt)}` : ''}
                  </p>
                </div>
                <ViewFileButton doc={d} />
              </li>
            ))}
          </ul>
        )}
        {data && data.total > PAGE_SIZE ? <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onPage={setPage} /> : null}
      </Card>
    </>
  );
}

function HistoryQueue() {
  const [search, setSearch] = useState('');
  const [action, setAction] = useState<VerificationAction | ''>('');
  const [result, setResult] = useState<RegistryCheck | ''>('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search);
  const size = 25;
  const { data, error, loading, refetch } = useApi(
    () => api.admin.verificationHistory({ page, pageSize: size, search: q || undefined, action: action || undefined, result: result || undefined }),
    [page, q, action, result],
  );
  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row">
        <SearchInput className="flex-1" placeholder="Search truck number, driver name or phone…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <FilterSelect label="Event" value={action} options={Object.values(VerificationAction).map((a) => ({ value: a, label: verificationActionLabel[a] }))} onChange={(v) => { setAction(v); setPage(1); }} />
        <FilterSelect label="Result" value={result} options={Object.values(RegistryCheck).filter((r) => r !== 'NOT_CHECKED').map((r) => ({ value: r, label: registryCheckLabel[r] }))} onChange={(v) => { setResult(v); setPage(1); }} />
      </div>
      <Card className="overflow-hidden">
        <CardHeader title="Verification history" subtitle="Every consent, record check, upload and decision. Licence numbers are masked." />
        {error ? (
          <ErrorState message={error} onRetry={refetch} />
        ) : loading && !data ? (
          <ListSkeleton />
        ) : !data?.items.length ? (
          <EmptyState icon={History} title="No events yet" message="Checks, uploads and decisions are recorded here." />
        ) : (
          <HistoryList items={data.items} showUser />
        )}
        {data && data.total > size ? <Pagination page={page} pageSize={size} total={data.total} onPage={setPage} /> : null}
      </Card>
    </>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-3 border-t border-line p-6">
      {Array.from({ length: 3 }).map((_, i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  );
}

export function VerificationSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-8 w-72" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
