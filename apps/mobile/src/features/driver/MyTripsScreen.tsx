import { formatINR, type BookingStatus } from '@goodskart/shared-types';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppText, Button, CardSkeleton, EmptyState, ErrorState, IconTile, Screen, Segmented } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { colors, radius, space } from '@/theme';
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
  const home = useApi(() => api.me.driverHome());
  const e = home.data?.earnings;
  const list = usePaged((page) => api.me.bookings({ page, pageSize: 10, ...query[tab] }), tab);
  return (
    <Screen refreshing={list.refreshing} onRefresh={() => { void list.refetch(); void home.refetch(); }}>
      <View style={styles.head}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="caption" color="primary" style={styles.eyebrow}>{t('driverWorkspace')}</AppText>
          <AppText variant="h1" accessibilityRole="header">{t('tabMyTrips')}</AppText>
        </View>
        <Button title={t('findALoad')} size="sm" iconLeft="search" fullWidth={false} onPress={() => router.push('/loads')} />
      </View>
      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={(['active', 'upcoming', 'done'] as Tab[]).map((v) => ({
          value: v,
          label: t(v === 'active' ? 'tripsActive' : v === 'upcoming' ? 'tripsUpcoming' : 'tripsDoneTab'),
          count: v === tab && !list.loading && !list.error ? list.total : undefined,
        }))}
      />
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
      {e ? (
        <View style={styles.earn}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <IconTile name="credit-card" tint="green" size={44} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText variant="small" color="textMuted">{t('monthEarnings')}</AppText>
              <AppText variant="h2" numberOfLines={1}>{formatINR(e.thisMonth)}</AppText>
            </View>
          </View>
          <View style={styles.earnRow}>
            <View style={styles.earnCell}>
              <AppText variant="caption" color="textMuted">{t('todayEarned')}</AppText>
              <AppText variant="bodyStrong">{formatINR(e.today)}</AppText>
            </View>
            <View style={styles.earnCell}>
              <AppText variant="caption" color="textMuted">{t('completedTrips')}</AppText>
              <AppText variant="bodyStrong">{String(home.data?.completedTrips ?? 0)}</AppText>
            </View>
          </View>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  eyebrow: { fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  earn: { gap: space.md, padding: space.lg, borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  earnRow: { flexDirection: 'row', gap: space.sm },
  earnCell: { flex: 1, gap: 2, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.background },
});
