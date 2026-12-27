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
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, FilterSelect, PageHeader, Pagination, SearchInput, Skeleton } from '@/components/ui';
import { HistoryList, statusTone, VehicleReviewCard, ViewFileButton } from '@/components/verification';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useApi, useDebounced } from '@/lib/use-api';

const PAGE_SIZE = 10;
type Tab = 'pending' | 'waiting' | 'approved' | 'rejected' | 'to-check' | 'documents' | 'history';
const TABS: { id: Tab; label: string }[] = [
  { id: 'pending', label: 'Ready to check' },
  { id: 'waiting', label: 'Waiting for RC' },
  { id: 'approved', label: 'Approved trucks' },
  { id: 'rejected', label: 'Rejected trucks' },
  { id: 'to-check', label: 'Documents to check' },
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
        subtitle={cfg.data?.autoApprove ? 'Clean DigiLocker matches are approved automatically. Only the rest wait here for you.' : 'Approve trucks and licences. Trucks without an RC wait on their own tab until the driver uploads one.'}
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
      {tab === 'pending' || tab === 'waiting' || tab === 'approved' || tab === 'rejected' ? (
        <TruckQueue key={tab} waiting={tab === 'waiting'} status={tab === 'pending' || tab === 'waiting' ? 'PENDING' : tab === 'approved' ? 'APPROVED' : 'REJECTED'} />
      ) : tab === 'documents' || tab === 'to-check' ? (
        <DocumentQueue key={tab} status={tab === 'documents' ? 'REJECTED' : 'PENDING'} />
      ) : (
        <HistoryQueue />
      )}
    </>
  );
}

function TruckQueue({ status, waiting }: { status: 'PENDING' | 'APPROVED' | 'REJECTED'; waiting: boolean }) {
  const canSelect = status === 'PENDING' && !waiting;
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search);
  const { data, error, loading, refetch } = useApi(() => api.admin.vehicleQueue({ status, evidence: status === 'PENDING' ? (waiting ? 'missing' : 'ready') : undefined, page, pageSize: PAGE_SIZE, search: q || undefined }), [status, waiting, page, q]);
  // Only what is on screen: nobody should approve a truck they cannot see.
  const picked = canSelect ? (data?.items ?? []).map((r) => r.vehicle.id).filter((id) => selected.includes(id)) : [];
  const approvePicked = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const r = await api.admin.approveVehicles(picked);
      setNotice([`${r.approved} approved.`, ...r.skipped.map((s) => `${s.registrationNumber}: ${s.reason}.`)].join(' '));
      setSelected([]);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
      await refetch();
    }
  };
  const title = waiting ? 'Trucks without an RC' : status === 'PENDING' ? 'Trucks waiting for a decision' : status === 'APPROVED' ? 'Approved trucks' : 'Rejected trucks';
  return (
    <>
      <SearchInput placeholder="Search truck number, driver name or phone…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      <Card className="overflow-hidden">
        <CardHeader title={title} subtitle={waiting ? 'Nothing to do here. A truck moves to Ready to check when the driver uploads the RC.' : status === 'PENDING' ? 'Oldest first. Open the RC, compare with the record, then decide.' : undefined} action={data ? <Badge tone={statusTone[status]}>{data.total}</Badge> : null} />
        {canSelect && (data?.items.length || notice) ? (
          <div className="flex flex-wrap items-center gap-3 border-t border-line px-6 py-3">
            {data?.items.length ? (
              <>
                <Button variant="secondary" className="h-10" onClick={() => setSelected(picked.length === data.items.length ? [] : data.items.map((r) => r.vehicle.id))}>
                  {picked.length === data.items.length ? 'Clear selection' : 'Select this page'}
                </Button>
                <Button className="h-10" disabled={!picked.length} loading={busy} onClick={approvePicked}>
                  Approve {picked.length || ''} selected
                </Button>
              </>
            ) : null}
            {notice ? <span className="text-sm text-muted">{notice}</span> : null}
          </div>
        ) : null}
        {error ? (
          <ErrorState message={error} onRetry={refetch} />
        ) : loading && !data ? (
          <ListSkeleton />
        ) : !data?.items.length ? (
          <EmptyState icon={Truck} title={q ? 'No matching trucks' : status === 'PENDING' ? 'Nothing waiting' : 'None yet'} message={q ? 'Try another search.' : status === 'PENDING' ? 'New trucks appear here when drivers add them.' : 'Trucks appear here after a decision.'} />
        ) : (
          <ul className="divide-y divide-line border-t border-line">
            {data.items.map((r) => (
              <VehicleReviewCard key={r.vehicle.id} row={r} onChanged={refetch} selected={picked.includes(r.vehicle.id)} onSelect={canSelect ? (on) => setSelected((s) => (on ? [...s, r.vehicle.id] : s.filter((x) => x !== r.vehicle.id))) : undefined} />
            ))}
          </ul>
        )}
        {data && data.total > PAGE_SIZE ? <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onPage={setPage} /> : null}
      </Card>
    </>
  );
}

const DOC_TYPES: DocumentType[] = ['DRIVING_LICENCE', 'VEHICLE_RC', 'VEHICLE_INSURANCE', 'VEHICLE_PERMIT', 'PAN_CARD', 'GST_CERTIFICATE', 'OTHER'];

function DocumentQueue({ status }: { status: 'PENDING' | 'REJECTED' }) {
  const rejected = status === 'REJECTED';
  const [search, setSearch] = useState('');
  const [type, setType] = useState<DocumentType | ''>('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search);
  const { data, error, loading, refetch } = useApi(() => api.admin.documentQueue({ status, type: type || undefined, page, pageSize: PAGE_SIZE, search: q || undefined }), [status, type, page, q]);
  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row">
        <SearchInput className="flex-1" placeholder="Search name, phone, document or truck number…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <FilterSelect label="Type" value={type} options={DOC_TYPES.map((t) => ({ value: t, label: documentTypeLabel[t] }))} onChange={(v) => { setType(v); setPage(1); }} />
      </div>
      <Card className="overflow-hidden">
        <CardHeader title={rejected ? 'Rejected documents' : 'Documents to check'} subtitle={rejected ? 'With the reason the user was given' : 'Oldest first. Open the name to approve or reject.'} action={data ? <Badge tone={statusTone[status]}>{data.total}</Badge> : null} />
        {error ? (
          <ErrorState message={error} onRetry={refetch} />
        ) : loading && !data ? (
          <ListSkeleton />
        ) : !data?.items.length ? (
          <EmptyState icon={FileText} title={rejected ? 'No rejected documents' : 'Nothing waiting'} message={rejected ? 'Documents you reject appear here with their reason.' : 'New uploads appear here.'} />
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
                  {rejected ? <p className="mt-1 text-danger">Reason: {d.reviewNote ?? '—'}</p> : null}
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
