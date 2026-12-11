import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Banner, BigTile, Button, CardSkeleton, EmptyState, ErrorState, Screen, SectionHeader } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/use-api';
import { space } from '@/theme';
import { HomeHeader } from '../HomeHeader';
import { KycBanner } from '../KycBanner';
import { BookingLine, BookingSummary } from '../market/SimpleCards';
import { callPhone } from '../market/TripCard';

/** Supplier home: Book a Truck, Post Goods, active shipments with Track, recent bookings. */
export function SupplierHome() {
  const t = useT();
  const { user, reload } = useAuth();
  const home = useApi(() => api.me.supplierHome());
  const active = useApi(() => api.me.bookings({ scope: 'active', pageSize: 5 }));
  const data = home.data;
  // Only trips with a confirmed driver can be tracked; requests still waiting show under Bookings.
  const rank = { IN_TRANSIT: 0, ACCEPTED: 1 } as Record<string, number>;
  const shipments = (active.data?.items ?? []).filter((b) => b.status in rank).sort((a, b) => rank[a.status]! - rank[b.status]!);
  const activeIds = new Set(shipments.map((b) => b.id));
  const recent = (data?.recentBookings ?? []).filter((b) => !activeIds.has(b.id)).slice(0, 5);

  return (
    <Screen refreshing={home.refreshing || active.refreshing} onRefresh={() => { void reload(); void home.refetch(); void active.refetch(); }}>
      <HomeHeader name={user?.name} />
      <KycBanner status={user?.kycStatus} role="SUPPLIER" />

      <View style={styles.tiles}>
        <BigTile icon="truck" label={t('bookATruck')} onPress={() => router.push('/market/post?mode=book')} />
        <BigTile icon="package" label={t('postGoods')} tone="soft" onPress={() => router.push('/post')} />
      </View>

      {data && data.newOffers > 0 ? (
        <Pressable onPress={() => router.push('/bookings')} accessibilityRole="button">
          <Banner icon="message-circle" tint="blue" title={data.newOffers === 1 ? t('oneOfferWaiting') : t('offersWaiting', { n: data.newOffers })} />
        </Pressable>
      ) : null}

      <SectionHeader title={t('activeShipments')} />
      {active.loading ? (
        <CardSkeleton />
      ) : active.error ? (
        <ErrorState message={active.error} onRetry={active.refetch} />
      ) : shipments.length === 0 ? (
        <EmptyState icon="truck" title={t('noShipments')} message={t('noShipmentsSub')} />
      ) : (
        shipments.map((b) => (
          <BookingSummary key={b.id} booking={b} onPress={() => router.push(`/market/track/${b.id}`)}>
            <View style={styles.actions}>
              {b.driverPhone ? (
                <View style={{ flex: 1 }}><Button title={t('call')} iconLeft="phone" variant="outline" size="md" onPress={() => callPhone(b.driverPhone)} /></View>
              ) : null}
              <View style={{ flex: 2 }}><Button title={t('trackShipment')} iconLeft="map-pin" size="md" onPress={() => router.push(`/market/track/${b.id}`)} /></View>
            </View>
          </BookingSummary>
        ))
      )}

      {home.error ? (
        <ErrorState message={home.error} onRetry={home.refetch} />
      ) : recent.length ? (
        <>
          <SectionHeader title={t('recentBookings')} action={t('seeAll')} onAction={() => router.push('/bookings')} />
          {recent.map((b) => <BookingLine key={b.id} booking={b} onPress={b.loadId ? () => router.push(`/market/my-load/${b.loadId}`) : undefined} />)}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', gap: space.md },
  actions: { flexDirection: 'row', gap: space.sm },
});
