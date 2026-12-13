import { router } from 'expo-router';
import { useState } from 'react';
import { Button, CardSkeleton, EmptyState, ErrorState, PageTitle, Screen, SectionHeader, Segmented } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { BookingLine, SupplierLoadLine } from '../market/SimpleCards';
import { TripCard } from '../market/TripCard';
import { usePaged } from '../market/usePaged';

type Tab = 'active' | 'past';

/**
 * Supplier Bookings.
 * Active: goods still looking for a truck (with offers count) and confirmed / on-the-way bookings (Call, Track).
 * Past: delivered or cancelled bookings, and loads that closed without a booking.
 */
export function BookingsScreen() {
  const t = useT();
  const [tab, setTab] = useState<Tab>('active');
  const open = useApi(() => (tab === 'active' ? api.loads.mine({ status: 'OPEN', pageSize: 20 }) : Promise.resolve(null)), [tab]);
  const closedLoads = useApi(
    async () => (tab === 'past' ? [...(await api.loads.mine({ status: 'CANCELLED', pageSize: 10 })).items, ...(await api.loads.mine({ status: 'EXPIRED', pageSize: 10 })).items] : null),
    [tab],
  );
  const bookings = usePaged((page) => api.me.bookings({ page, pageSize: 10, scope: tab }), tab);
  const refresh = () => { void open.refetch(); void closedLoads.refetch(); void bookings.refetch(); };

  const loading = bookings.loading || (tab === 'active' ? open.loading : closedLoads.loading);
  const error = bookings.error ?? (tab === 'active' ? open.error : closedLoads.error);
  const openLoads = open.data?.items ?? [];
  const closed = closedLoads.data ?? [];
  const empty = bookings.items.length === 0 && (tab === 'active' ? openLoads.length === 0 : closed.length === 0);

  return (
    <Screen refreshing={bookings.refreshing} onRefresh={refresh}>
      <PageTitle
        eyebrow={t('shipments')}
        title={t('tabBookings')}
        right={<Button title={t('postGoods')} size="sm" iconLeft="plus" fullWidth={false} onPress={() => router.push('/post')} />}
      />
      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: 'active', label: t('bookingsActive'), count: tab === 'active' && !loading && !error ? bookings.total + openLoads.length : undefined },
          { value: 'past', label: t('bookingsPast') },
        ]}
      />

      {loading ? (
        <CardSkeleton />
      ) : error ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : empty ? (
        <EmptyState icon="package" title={t('noBookings')} message={t('noBookingsSub')} actionLabel={t('postGoods')} onAction={() => router.push('/post')} />
      ) : tab === 'active' ? (
        <>
          {openLoads.map((l) => <SupplierLoadLine key={l.id} load={l} onPress={() => router.push(`/market/my-load/${l.id}`)} />)}
          {bookings.items.map((b) => (
            <TripCard key={b.id} booking={b} role="SUPPLIER" onChanged={(nb) => (nb.status === b.status ? bookings.setItems((xs) => xs.map((x) => (x.id === nb.id ? nb : x))) : refresh())} />
          ))}
        </>
      ) : (
        <>
          {bookings.items.map((b) => <BookingLine key={b.id} booking={b} onPress={b.loadId ? () => router.push(`/market/my-load/${b.loadId}`) : undefined} />)}
          {closed.length ? <SectionHeader title={t('postGoods')} /> : null}
          {closed.map((l) => <SupplierLoadLine key={l.id} load={l} onPress={() => router.push(`/market/my-load/${l.id}`)} />)}
        </>
      )}
      {!loading && bookings.hasMore ? <Button title={t('loadMore')} variant="secondary" size="md" loading={bookings.loadingMore} onPress={bookings.loadMore} /> : null}
    </Screen>
  );
}
