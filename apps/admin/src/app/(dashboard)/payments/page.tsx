'use client';

import { formatINR, type PaymentRecord, type PaymentStatus } from '@goodskart/shared-types';
import { CreditCard, RefreshCw, Webhook } from 'lucide-react';
import { useState } from 'react';
import { bookingTone, formatDate } from '@/components/bookings';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, FilterSelect, PageHeader, Pagination, SearchInput, Skeleton, type Tone } from '@/components/ui';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useApi, useDebounced } from '@/lib/use-api';

const PAGE_SIZE = 10;
const statusLabel: Record<PaymentStatus, string> = { CREATED: 'Checkout opened', AUTHORIZED: 'Authorised', CAPTURED: 'Captured', PARTIALLY_REFUNDED: 'Part refunded', REFUNDED: 'Refunded', FAILED: 'Failed' };
const statusTone: Record<PaymentStatus, Tone> = { CREATED: 'gray', AUTHORIZED: 'sky', CAPTURED: 'green', PARTIALLY_REFUNDED: 'violet', REFUNDED: 'violet', FAILED: 'red' };
const statusOptions = (Object.keys(statusLabel) as PaymentStatus[]).map((v) => ({ value: v, label: statusLabel[v] }));
const time = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** /payments: Razorpay transactions, refunds and verified webhook deliveries. */
export default function PaymentsPage() {
  const [tab, setTab] = useState<'payments' | 'events'>('payments');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<PaymentStatus | ''>('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search);
  const list = useApi(() => api.admin.payments({ page, pageSize: PAGE_SIZE, search: q || undefined, status: status || undefined }), [page, q, status]);
  const cfg = list.data?.config;

  return (
    <>
      <PageHeader
        eyebrow="Money"
        title="Payments"
        subtitle="Supplier payments through Razorpay. Money goes to Apna Vahaan's Razorpay account; nothing is held in escrow and driver payouts are not part of the app yet."
        actions={
          cfg ? (
            cfg.enabled ? (
              <Badge tone={cfg.mode === 'test' ? 'amber' : 'green'} dot>{cfg.mode === 'test' ? 'Razorpay TEST mode' : 'Razorpay LIVE'}{cfg.webhook ? ' · webhook on' : ' · webhook secret missing'}</Badge>
            ) : (
              <Badge tone="gray" dot>Payments not configured</Badge>
            )
          ) : null
        }
      />
      {list.data && list.data.refundsNeeded > 0 ? (
        <div className="rounded-2xl bg-warning-soft px-4 py-3 text-sm font-semibold text-warning">{list.data.refundsNeeded} paid booking{list.data.refundsNeeded === 1 ? ' was' : 's were'} cancelled. Check whether a refund is due.</div>
      ) : null}
      <div className="flex gap-2" role="tablist">
        {(['payments', 'events'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cn('h-10 rounded-full px-4 text-sm font-semibold', tab === t ? 'bg-navy text-white' : 'bg-surface text-muted ring-1 ring-line hover:text-ink')}>
            {t === 'payments' ? 'Transactions' : 'Webhook log'}
          </button>
        ))}
      </div>
      {tab === 'events' ? (
        <Events />
      ) : (
        <>
          <div className="flex flex-col gap-3 sm:flex-row">
            <SearchInput className="flex-1" placeholder="Search booking GK-…, order_… or pay_…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            <FilterSelect label="Status" value={status} options={statusOptions} onChange={(v) => { setStatus(v); setPage(1); }} />
          </div>
          <Card className="overflow-hidden">
            {list.error ? (
              <ErrorState message={list.error} onRetry={list.refetch} />
            ) : list.loading && !list.data ? (
              <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>
            ) : !list.data?.items.length ? (
              <EmptyState icon={CreditCard} title={q || status ? 'No matching payments' : 'No payments yet'} message={cfg?.enabled ? 'Payments appear when a supplier opens Pay on a booking.' : 'Add the Razorpay test keys to apps/api/.env to switch payments on (docs/maps-tracking-payments.md).'} />
            ) : (
              <ul className="divide-y divide-line">
                {list.data.items.map((p) => <PaymentRow key={p.id} p={p} canAct={!!cfg?.enabled} onChanged={list.refetch} />)}
              </ul>
            )}
            {list.data && list.data.total > PAGE_SIZE ? <Pagination page={page} pageSize={PAGE_SIZE} total={list.data.total} onPage={setPage} /> : null}
          </Card>
        </>
      )}
    </>
  );
}

function PaymentRow({ p, canAct, onChanged }: { p: PaymentRecord; canAct: boolean; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<'refund' | 'sync'>();
  const [error, setError] = useState<string>();
  const committed = p.refunds.filter((r) => r.status !== 'FAILED').reduce((s, r) => s + r.amount, 0);
  const left = p.amount - committed;
  const refundable = canAct && (p.status === 'CAPTURED' || p.status === 'PARTIALLY_REFUNDED') && left > 0;

  const run = async (what: 'refund' | 'sync') => {
    setBusy(what);
    setError(undefined);
    try {
      if (what === 'refund') {
        await api.admin.refund(p.id, { amount: amount ? Number(amount) : undefined, reason });
        setAmount('');
        setReason('');
      } else await api.admin.syncPayment(p.id);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <li className="px-5 py-4">
      <button className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <div className="min-w-40 flex-1">
          <p className="font-semibold">{p.bookingCode} · {p.route}</p>
          <p className="text-xs text-muted">{p.supplierName} · {time(p.createdAt)}{p.method ? ` · ${p.method}` : ''}</p>
        </div>
        <Badge tone={bookingTone[p.bookingStatus]}>Booking {p.bookingStatus.toLowerCase().replace('_', ' ')}</Badge>
        <p className="w-28 text-right font-bold">{formatINR(p.amount)}</p>
        <Badge tone={statusTone[p.status]} dot>{statusLabel[p.status]}{p.mode === 'test' ? ' · test' : ''}</Badge>
      </button>
      {open ? (
        <div className="mt-4 grid gap-4 rounded-2xl bg-canvas p-4 text-sm lg:grid-cols-2">
          <dl className="space-y-1.5">
            <Row k="Razorpay order" v={p.razorpayOrderId} />
            <Row k="Razorpay payment" v={p.razorpayPaymentId ?? '—'} />
            <Row k="Signature verified" v={p.signatureVerified ? 'Yes (checkout)' : 'No (webhook or not paid)'} />
            <Row k="Captured" v={p.capturedAt ? time(p.capturedAt) : '—'} />
            <Row k="Refunded" v={formatINR(p.refunded)} />
            {p.errorDescription ? <Row k="Error" v={p.errorDescription} /> : null}
          </dl>
          <div className="space-y-3">
            {p.refunds.length ? (
              <ul className="space-y-1">
                {p.refunds.map((r) => (
                  <li key={r.id} className="flex justify-between gap-2"><span>{formatINR(r.amount)} · {r.reason ?? 'Refund'}<span className="block text-xs text-muted">{r.razorpayRefundId} · {formatDate(r.createdAt)}</span></span><Badge tone={r.status === 'PROCESSED' ? 'green' : r.status === 'FAILED' ? 'red' : 'amber'}>{r.status.toLowerCase()}</Badge></li>
                ))}
              </ul>
            ) : null}
            {refundable ? (
              <div className="flex flex-col gap-2 sm:flex-row">
                <input className="h-11 w-full rounded-xl border border-line bg-surface px-3 sm:w-36" inputMode="decimal" placeholder={`₹ max ${left / 100}`} value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Refund amount in rupees (empty = all that is left)" />
                <input className="h-11 flex-1 rounded-xl border border-line bg-surface px-3" placeholder="Reason (shown in history)" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Refund reason" />
                <Button variant="dark" loading={busy === 'refund'} disabled={reason.trim().length < 3} onClick={() => run('refund')}>Refund</Button>
              </div>
            ) : null}
            {canAct ? <Button variant="secondary" loading={busy === 'sync'} onClick={() => run('sync')}><RefreshCw className="size-4" />Re-check with Razorpay</Button> : null}
            {error ? <p className="text-danger">{error}</p> : null}
          </div>
        </div>
      ) : null}
    </li>
  );
}

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="break-all text-right font-medium">{v}</dd></div>
);

function Events() {
  const ev = useApi(() => api.admin.paymentEvents());
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Verified webhook deliveries" subtitle="Only deliveries with a valid Razorpay signature are recorded. Each event is applied once." />
      {ev.error ? (
        <ErrorState message={ev.error} onRetry={ev.refetch} />
      ) : ev.loading && !ev.data ? (
        <div className="p-5"><Skeleton className="h-16" /></div>
      ) : !ev.data?.length ? (
        <EmptyState icon={Webhook} title="No webhook deliveries yet" message="Add the webhook in the Razorpay Dashboard (Test mode) pointing at /api/v1/payments/webhook." />
      ) : (
        <ul className="divide-y divide-line border-t border-line text-sm">
          {ev.data.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
              <code className="font-semibold">{e.event}</code>
              <span className="text-muted">{e.bookingCode ?? '—'}</span>
              <span className="flex-1 text-muted">{e.outcome}</span>
              <span className="text-xs text-subtle">{time(e.receivedAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
