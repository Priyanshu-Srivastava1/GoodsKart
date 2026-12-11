import type { BookingStatus } from '@goodskart/shared-types';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Button, CardSkeleton, EmptyState, ErrorState, PageTitle, Screen, Segmented } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { usePaged } from '../market/usePaged';
import { TripCard } from '../market/TripCard';

type Tab = 'active' | 'upcoming' | 'done';
const query: Record<Tab, { scope: 'active' | 'past'; status?: BookingStatus; trip?: 'started' | 'notStarted' }> = {
  active: { scope: 'active', trip: 'started' },
  upcoming: { scope: 'active', trip: 'notStarted' },
  done: { scope: 'past' },
};

/** My Trips: Active (trip started), Upcoming (confirmed, not started), Done. */
export function MyTripsScreen() {
  const t = useT();
  const [tab, setTabState] = useState<Tab>('active');
  const touched = useRef(false);
  const setTab = (v: Tab) => {
    touched.current = true;
    setTabState(v);
  };
  // No trip running yet? Open on Upcoming, where the confirmed trip with its Start button is.
  useEffect(() => {
    void api.me
      .bookings({ page: 1, pageSize: 1, ...query.active })
      .then((r) => {
        if (!touched.current && r.total === 0) setTabState('upcoming');
      })
      .catch(() => undefined);
  }, []);
  const list = usePaged((page) => api.me.bookings({ page, pageSize: 10, ...query[tab] }), tab);
  return (
    <Screen refreshing={list.refreshing} onRefresh={list.refetch}>
      <PageTitle title={t('tabMyTrips')} />
      <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'active', label: t('tripsActive') }, { value: 'upcoming', label: t('tripsUpcoming') }, { value: 'done', label: t('tripsDoneTab') }]} />
      {list.loading ? (
        <CardSkeleton />
      ) : list.error ? (
        <ErrorState message={list.error} onRetry={list.refetch} />
      ) : list.items.length === 0 ? (
        <EmptyState icon="truck" title={t('noTrips')} message={t('noTripsSub')} actionLabel={t('findLoads')} onAction={() => router.push('/loads')} />
      ) : (
        list.items.map((b) => (
          <TripCard
            key={b.id}
            booking={b}
            role="DRIVER"
            // A trip that moves to another tab leaves this list.
            onChanged={(nb) => (nb.status === b.status && nb.tripStage === b.tripStage ? list.setItems((xs) => xs.map((x) => (x.id === nb.id ? nb : x))) : void list.refetch())}
          />
        ))
      )}
      {list.hasMore ? <Button title={t('loadMore')} variant="secondary" size="md" loading={list.loadingMore} onPress={list.loadMore} /> : null}
    </Screen>
  );
}
