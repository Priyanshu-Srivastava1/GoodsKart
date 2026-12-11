import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { GKMap, MapShell, useHeading, type MapPoint } from '@/components/map';
import { AppText, Banner, Button, Card, CardSkeleton, ErrorState, Icon, Screen, StatusPill, TopRow } from '@/components/ui';
import { useI18n } from '@/i18n';
import { etaText, timeAgo } from '@/i18n/labels';
import { useAuth } from '@/lib/auth';
import { useLiveTrack } from '@/lib/live';
import { colors, radius, space } from '@/theme';
import { PaymentCard } from '../payments/PaymentCard';
import { mapPoints, shipmentText, stageTint, TripSteps } from '../trip/tripUi';
import { callPhone } from './TripCard';

/**
 * Supplier: Track Shipment, Ola-style. Full map with the moving truck (ETA bubble on it), the road route, pickup and
 * drop. The sheet shows status, arrival time, km left, when the truck last reported, driver, truck number and
 * Call Driver, then the trip steps and payment. Live over Socket.IO; reconnects when the network returns; the
 * truck disappears once the trip is completed (tracking stops on the server).
 */
export function TrackScreen() {
  const { t, lang } = useI18n();
  const { id } = useLocalSearchParams<{ id: string }>();
  const isDriver = useAuth().user?.role === 'DRIVER';
  useEffect(() => {
    if (isDriver && id) router.replace(`/market/trip/${id}`);
  }, [isDriver, id]);
  const live = useLiveTrack(isDriver ? undefined : id);
  const d = live.track;
  const active = !!d && d.status !== 'CANCELLED' && d.stage !== 'COMPLETED';
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/home'));

  // Truck direction: GPS heading from the driver's phone, else worked out from the last two positions.
  const heading = useHeading(d?.truck, d?.truck?.heading);
  /** "Follow truck": the location button keeps the camera on the moving truck until the map is dragged. */
  const [followTruck, setFollowTruck] = useState(false);
  const points = useMemo<MapPoint[]>(() => {
    if (!d) return [];
    const eta = d.etaMinutes != null && d.tracking.live ? etaText(t, d.etaMinutes) : undefined;
    return mapPoints(t, d).map((p) => (p.kind === 'truck' ? { ...p, label: eta, heading } : p));
  }, [d, t, heading]);

  if (!d) {
    return (
      <Screen refreshing={false} onRefresh={live.refetch}>
        <TopRow back onBack={goBack} />
        {live.loading ? <CardSkeleton lines={4} /> : <ErrorState message={live.error ?? ''} onRetry={live.refetch} />}
      </Screen>
    );
  }

  const progress = d.phase === 'TO_DROP' && d.distanceLeftKm != null && d.route.distanceKm > 0 ? Math.min(1, Math.max(0, 1 - d.distanceLeftKm / d.route.distanceKm)) : null;
  const updated = d.truck?.updatedAt ? new Date(d.truck.updatedAt) : null;
  const stale = updated ? Date.now() - updated.getTime() > 5 * 60_000 : false;
  const clock = updated ? updated.toLocaleTimeString(lang === 'hi' ? 'hi-IN' : 'en-IN', { hour: 'numeric', minute: '2-digit' }) : null;

  return (
    <MapShell
      map={(insets) => <GKMap
          fill
          points={points}
          polyline={d.route.polyline}
          insets={insets}
          traffic={active}
          onLocate={d.truck ? () => setFollowTruck((f) => !f) : undefined}
          locateActive={followTruck && !!d.truck}
          follow={followTruck && d.truck ? { lat: d.truck.lat, lng: d.truck.lng } : null}
          onUserMove={() => setFollowTruck(false)}
        />}
      top={
        <View style={styles.topRow}>
          <Pressable onPress={goBack} hitSlop={10} style={styles.back} accessibilityRole="button" accessibilityLabel={t('back')}>
            <Icon name="arrow-left" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong" numberOfLines={1}>{`${d.pickup.city} → ${d.drop.city}`}</AppText>
            <AppText variant="caption" color="textMuted">{d.code}</AppText>
          </View>
          {active && d.tracking.live ? <StatusPill label={live.connected && live.online ? t('liveNow') : t('reconnecting')} tint={live.connected && live.online ? 'green' : 'amber'} /> : null}
        </View>
      }
      summary={
        <View style={{ gap: space.sm }}>
          <View style={styles.rowBetween}>
            <StatusPill label={shipmentText(t, d)} tint={d.status === 'CANCELLED' ? 'red' : stageTint[d.stage]} />
            {clock && d.tracking.live ? <AppText variant="caption" color={stale ? 'warning' : 'textMuted'}>{t('updatedAt', { time: clock, ago: timeAgo(t, d.truck?.updatedAt) })}</AppText> : null}
          </View>
          {active && d.tracking.live && d.etaMinutes != null && d.distanceLeftKm != null ? (
            <View style={{ gap: 4 }}>
              <AppText variant="small" color="textMuted">{d.phase === 'TO_PICKUP' ? t('reachesPickupIn') : t('reachesIn')}</AppText>
              <View style={styles.rowBetween}>
                <AppText variant="display">{etaText(t, d.etaMinutes)}</AppText>
                <AppText variant="h3" color="primary">{t('kmToGoShort', { n: d.distanceLeftKm })}</AppText>
              </View>
              {progress != null ? (
                <View style={styles.bar}><View style={[styles.barFill, { width: `${Math.round(progress * 100)}%` }]} /></View>
              ) : null}
              <AppText variant="caption" color="textSubtle">{d.etaSource === 'google' ? t('etaGoogle') : t('etaEstimateShort')}</AppText>
            </View>
          ) : null}
        </View>
      }
      footer={active && d.driver.phone ? <Button title={t('callDriver')} variant="success" iconLeft="phone" onPress={() => callPhone(d.driver.phone)} /> : undefined}
    >
      {!live.online ? <Banner icon="wifi-off" tint="amber" title={t('offlineShowingLast')} /> : null}
      {d.status === 'CANCELLED' ? (
        <Banner icon="x-circle" tint="red" title={t('st_CANCELLED')} />
      ) : d.stage === 'COMPLETED' ? (
        <Banner icon="check-circle" tint="green" title={t('tripDone')} message={t('trackingStoppedSupplier')} />
      ) : d.stage === 'NOT_STARTED' ? (
        <Banner icon="clock" tint="amber" title={t('notStartedYet')} message={t('routeKmTime', { km: d.route.distanceKm, time: etaText(t, d.route.durationMinutes) })} />
      ) : !d.truck ? (
        <Banner icon="loader" tint="blue" title={t('waitingForGps')} />
      ) : stale ? (
        <Banner icon="alert-triangle" tint="amber" title={t('gpsStale')} />
      ) : null}

      <Card style={styles.driver}>
        <View style={styles.avatar}><Icon name="truck" color="primary" /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodyStrong">{d.driver.name ?? t('driver')}</AppText>
          {d.driver.vehicleNumber ? <AppText variant="small" color="textMuted">{t('truckNo', { no: d.driver.vehicleNumber })}</AppText> : null}
          {d.truck?.nearCity && d.tracking.live ? <AppText variant="caption" color="textMuted">{t('nearCity', { city: d.truck.nearCity })}</AppText> : null}
        </View>
        {active && d.driver.phone ? (
          <Pressable onPress={() => callPhone(d.driver.phone)} style={styles.call} accessibilityRole="button" accessibilityLabel={t('callDriver')}>
            <Icon name="phone" color="success" />
          </Pressable>
        ) : null}
      </Card>

      {d.status !== 'CANCELLED' ? <TripSteps stage={d.stage} /> : null}
      <PaymentCard bookingId={d.bookingId} />
    </MapShell>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  back: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  bar: { height: 8, borderRadius: 4, backgroundColor: colors.canvas, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4, backgroundColor: colors.primary },
  driver: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  call: { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors.successSoft, alignItems: 'center', justifyContent: 'center' },
});
