'use client';

import { formatINR, formatNumberIN } from '@goodskart/shared-types';
import { ArrowRight, Boxes, MessageSquare, Building2, IndianRupee, Navigation, Package, FileText, ShieldAlert, Truck, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { bookingColumns } from '@/components/bookings';
import { Card, CardHeader, DataTable, PageHeader, Skeleton, StatCard } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { useApi } from '@/lib/use-api';
import { greetingFor, useNow } from '@/lib/use-now';

export default function OverviewPage() {
  const { user } = useAuth();
  const now = useNow();
  const stats = useApi(() => api.admin.overview());
  const recent = useApi(() => api.admin.bookings({ pageSize: 6 }));
  const s = stats.data;
  const onlinePct = s && s.totalDrivers ? Math.round((s.onlineDrivers / s.totalDrivers) * 100) : 0;

  return (
    <>
      <PageHeader
        eyebrow={`${greetingFor(now)}, ${user?.name?.split(' ')[0] ?? 'team'}`}
        title="Here's what's moving today."
        actions={
          <Link href="/bookings" className="inline-flex h-11 items-center gap-2 rounded-xl bg-navy px-5 text-sm font-semibold text-white hover:bg-navy-deep">
            View all bookings <ArrowRight className="size-4" />
          </Link>
        }
      />

      {stats.error ? (
        <Card className="px-6 py-4 text-sm text-danger" role="alert">
          Couldn&apos;t load marketplace stats: {stats.error}{' '}
          <button className="font-semibold underline" onClick={stats.refetch}>
            Retry
          </button>
        </Card>
      ) : null}

      {/* 1. What needs a person today comes first. */}
      <section aria-label="Needs attention" className="space-y-3">
        <h2 className="text-[15px] font-semibold uppercase tracking-wide text-subtle">Needs your attention</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <AttentionTile href="/drivers" icon={ShieldAlert} tone="warning" label="KYC waiting for review" value={s?.pendingKyc} loading={stats.loading} />
          <AttentionTile href="/verification" icon={Truck} tone="warning" label="Trucks to verify" value={s?.pendingVehicles} loading={stats.loading} />
          <AttentionTile href="/verification?tab=documents" icon={FileText} tone="warning" label="Documents to check" value={s?.pendingDocuments} loading={stats.loading} />
          <AttentionTile href="/loads" icon={Boxes} tone="primary" label="Open loads looking for a truck" value={s?.openLoads} loading={stats.loading} />
          <AttentionTile href="/loads" icon={MessageSquare} tone="primary" label="Driver offers awaiting suppliers" value={s?.pendingOffers} loading={stats.loading} />
        </div>
      </section>

      {/* 2. Key numbers. */}
      <section className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-4" aria-label="Key numbers">
        <StatCard icon={Package} tone="blue" loading={stats.loading} value={formatNumberIN(s?.totalBookings ?? 0)} label="Total bookings" />
        <StatCard icon={Navigation} tone="violet" loading={stats.loading} value={formatNumberIN(s?.activeTrips ?? 0)} label="Active trips" />
        <StatCard icon={Truck} tone="green" loading={stats.loading} value={formatNumberIN(s?.onlineDrivers ?? 0)} label="Drivers online now" note={s ? `of ${s.totalDrivers}` : undefined} />
        <StatCard icon={IndianRupee} tone="amber" loading={stats.loading} value={formatINR(s?.gmvThisMonth ?? 0, { compact: true })} label="GMV this month" />
      </section>

      {/* 3. Detail. */}
      <section className="grid grid-cols-1 gap-5 2xl:grid-cols-[1fr_360px]">
        <Card className="overflow-hidden">
          <CardHeader
            title="Recent bookings"
            subtitle="Latest trips across the network"
            action={
              <Link href="/bookings" className="rounded-xl border border-line px-3.5 py-2 text-sm font-semibold hover:bg-canvas">
                View all
              </Link>
            }
          />
          <DataTable
            columns={bookingColumns.filter((c) => ['code', 'route', 'driver', 'fare', 'status'].includes(c.key))}
            rows={recent.data?.items}
            rowKey={(b) => b.id}
            loading={recent.loading}
            error={recent.error}
            onRetry={recent.refetch}
            skeletonRows={5}
            empty={{ icon: Package, title: 'No bookings yet', message: 'Bookings appear here as soon as suppliers start posting loads.' }}
          />
        </Card>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 2xl:grid-cols-1 2xl:content-start">
          <Card className="p-6">
            <h2 className="text-[17px] font-semibold">Fleet availability</h2>
            <p className="text-sm text-muted">Drivers online right now</p>
            <div className="mt-6 flex items-center gap-6">
              {stats.loading ? (
                <Skeleton className="size-28 rounded-full" />
              ) : (
                <div
                  className="grid size-28 shrink-0 place-items-center rounded-full"
                  style={{ background: `conic-gradient(var(--color-success) ${onlinePct * 3.6}deg, var(--color-line) 0deg)` }}
                  role="img"
                  aria-label={`${onlinePct}% of drivers online`}>
                  <div className="grid size-20 place-items-center rounded-full bg-surface text-2xl font-bold">{onlinePct}%</div>
                </div>
              )}
              <div className="text-sm">
                <p className="font-semibold">
                  {s?.onlineDrivers ?? 0} of {s?.totalDrivers ?? 0} online
                </p>
                <p className="mt-1 text-muted">Offline drivers can&apos;t receive load requests.</p>
              </div>
            </div>
          </Card>
          <Link href="/suppliers" className="block">
            <Card className="flex items-center gap-4 p-5 hover:bg-canvas/60">
              <span className="grid size-11 place-items-center rounded-xl bg-primary-soft text-primary">
                <Building2 className="size-5" aria-hidden />
              </span>
              <span className="flex-1 text-sm font-medium">Registered suppliers</span>
              <span className="text-2xl font-bold tabular-nums">{stats.loading ? '–' : (s?.totalSuppliers ?? 0)}</span>
            </Card>
          </Link>
        </div>
      </section>
    </>
  );
}

function AttentionTile({ href, icon: Icon, tone, label, value, loading }: { href: string; icon: LucideIcon; tone: 'warning' | 'primary'; label: string; value: number | undefined; loading: boolean }) {
  const hot = !loading && (value ?? 0) > 0;
  return (
    <Link
      href={href}
      className={cn(
        'flex items-center gap-4 rounded-2xl border p-4 transition-colors sm:p-5',
        hot ? (tone === 'warning' ? 'border-warning/30 bg-warning-soft hover:opacity-90' : 'border-primary/20 bg-primary-soft hover:opacity-90') : 'border-line bg-surface hover:bg-canvas',
      )}>
      <span className={cn('grid size-11 shrink-0 place-items-center rounded-xl bg-surface', tone === 'warning' ? 'text-warning' : 'text-primary')}>
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="flex-1 text-[15px] font-medium leading-snug">{label}</span>
      <span className="text-2xl font-bold tabular-nums">{loading ? '–' : (value ?? 0)}</span>
      <ArrowRight className="size-4 text-muted" aria-hidden />
    </Link>
  );
}
