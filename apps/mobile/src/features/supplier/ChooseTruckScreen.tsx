import { formatINR, type TruckSearchResult } from '@goodskart/shared-types';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, Banner, Button, Card, CardSkeleton, EmptyState, ErrorState, Icon, PageTitle, Screen, StatusPill, TopRow } from '@/components/ui';
import { useI18n, type Lang, type T } from '@/i18n';
import { shortDate, tonnes, truckLabel } from '@/i18n/labels';
import { api } from '@/lib/api';
import { errorMessage, useApi } from '@/lib/use-api';
import { space } from '@/theme';
import { GKMap, type MapPoint } from '@/components/map';
import { usePaged } from '../market/usePaged';

const availability = (t: T, lang: Lang, x: TruckSearchResult) =>
  x.availability === 'AVAILABLE' ? t('availableNow') : x.availability === 'ON_TRIP' ? t('onTrip') : x.availableFrom ? t('freeFrom', { date: shortDate(lang, x.availableFrom) }) : t('availableNow');

/** Book a Truck, last step: trucks near the pickup that fit the load. Ask any of them, or wait for offers. */
export function ChooseTruckScreen() {
  const { t, lang } = useI18n();
  const { id, posted, photoError } = useLocalSearchParams<{ id: string; posted?: string; photoError?: string }>();
  const load = useApi(() => api.loads.mineDetail(id), [id]);
  const l = load.data;
  const [asked, setAsked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const key = l ? `${l.id}:${l.pickup.city}` : '';
  const trucks = usePaged(
    (page) =>
      l
        ? api.trucks.search({ city: l.pickup.city, state: l.pickup.state, lat: l.pickup.lat, lng: l.pickup.lng, availability: 'available', dropCity: l.drop.city, dropState: l.drop.state, minCapacity: l.minCapacityTonnes, truckType: l.truckType ?? undefined, radiusKm: 200, page, pageSize: 10 })
        : Promise.resolve({ items: [], total: 0, page: 1, pageSize: 10, tripKm: null }),
    key,
  );
  const invited = new Set([...(l?.invites.map((iv) => iv.vehicle.id) ?? []), ...asked]);

  const ask = async (vehicleId: string) => {
    setBusy(vehicleId);
    setError(undefined);
    try {
      const r = await api.loads.invite(id, vehicleId);
      load.setData(r);
      setAsked((s) => new Set(s).add(vehicleId));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  };
  const done = () => router.replace(`/market/my-load/${id}`);

  return (
    <Screen refreshing={trucks.refreshing} onRefresh={trucks.refetch} footer={<Button title={t('waitForOffers')} variant="secondary" onPress={done} />}>
      <TopRow back onBack={done} />
      {posted && l ? <Banner icon="check-circle" tint="green" title={t('posted', { city: l.pickup.city })} /> : null}
      {photoError ? <Banner icon="alert-circle" tint="amber" title={t('photosFailed')} /> : null}
      <PageTitle eyebrow={t('bookATruck')} title={t('chooseATruck')} subtitle={l ? t('chooseTruckSub', { city: l.pickup.city }) : undefined} />
      {error ? <Banner icon="alert-circle" tint="red" failed title={error} /> : null}

      {load.loading || (l && trucks.loading) ? (
        <CardSkeleton />
      ) : load.error || !l ? (
        <ErrorState message={load.error ?? t('somethingWrong')} onRetry={load.refetch} />
      ) : trucks.error ? (
        <ErrorState message={trucks.error} onRetry={trucks.refetch} />
      ) : trucks.items.length === 0 ? (
        <EmptyState icon="truck" title={t('chooseATruck')} message={t('noTrucksNear')} />
      ) : (
        <>
        <TrucksMap load={l} trucks={trucks.items} />
        {trucks.items.map((x) => {
          const on = invited.has(x.vehicleId);
          return (
            <Card key={x.vehicleId} style={{ gap: space.sm }}>
              <View style={styles.row}>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="h3">{x.registrationNumber}</AppText>
                  <AppText variant="small" color="textMuted">{`${truckLabel(t, x.truckType)} · ${tonnes(t, x.capacityTonnes)}`}</AppText>
                </View>
                {x.estimatedFreight != null ? <AppText variant="h3">{formatINR(x.estimatedFreight)}</AppText> : null}
              </View>
              <View style={styles.row}>
                <Icon name="user" size={18} color="textMuted" />
                <AppText variant="body" style={{ flex: 1 }} numberOfLines={1}>{x.driver.name}</AppText>
                {x.driver.verified ? <StatusPill label={t('verifiedBadge')} tint="green" /> : null}
              </View>
              <View style={[styles.row, { flexWrap: 'wrap' }]}>
                <StatusPill label={availability(t, lang, x)} tint={x.availability === 'AVAILABLE' ? 'green' : 'amber'} />
                {x.distanceKm != null ? <StatusPill label={t('awayKm', { n: x.distanceKm })} tint="navy" /> : null}
                <StatusPill label={x.driver.completedTrips ? t('trips', { n: x.driver.completedTrips }) : t('newDriver')} tint="navy" />
              </View>
              <Button title={on ? t('asked') : t('askThisTruck')} variant={on ? 'secondary' : 'primary'} size="md" disabled={on || !!busy} loading={busy === x.vehicleId} onPress={() => ask(x.vehicleId)} />
            </Card>
          );
        })}
        </>
      )}
      {trucks.hasMore ? <Button title={t('loadMore')} variant="secondary" size="md" loading={trucks.loadingMore} onPress={trucks.loadMore} /> : null}
    </Screen>
  );
}

/** Pickup, drop and the available trucks, placed at their current city (never a driver's exact position). */
function TrucksMap({ load, trucks }: { load: { pickup: { lat: number; lng: number; city: string }; drop: { lat: number; lng: number; city: string } }; trucks: TruckSearchResult[] }) {
  const { t } = useI18n();
  // Trucks in the same city would sit on top of each other: fan them out a little around the city centre.
  const seen = new Map<string, number>();
  const points: MapPoint[] = [
    { key: 'pickup', kind: 'pickup', lat: load.pickup.lat, lng: load.pickup.lng, title: `${t('pickup')}: ${load.pickup.city}` },
    { key: 'drop', kind: 'drop', lat: load.drop.lat, lng: load.drop.lng, title: `${t('destination')}: ${load.drop.city}` },
    ...trucks.flatMap((x) => {
      if (!x.approxLocation) return [];
      const k = `${x.approxLocation.lat},${x.approxLocation.lng}`;
      const n = seen.get(k) ?? 0;
      seen.set(k, n + 1);
      const a = n * 2.4;
      const r = n ? 0.03 : 0;
      return [{ key: x.vehicleId, kind: 'truckApprox' as const, lat: x.approxLocation.lat + r * Math.sin(a), lng: x.approxLocation.lng + r * Math.cos(a), title: `${x.registrationNumber} · ${x.currentCity}` }];
    }),
  ];
  return (
    <View style={{ gap: 4 }}>
      <GKMap points={points} height={200} />
      <AppText variant="caption" color="textSubtle">{t('trucksByCity')}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
