import { decodePolyline, encodePolyline, snapToPath, splitPathAt, SNAP_MAX_OFF_M, type TrackInfo } from '@goodskart/shared-types';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { bearing, GKMap, MapShell, useHeading, type MapLine, type MapPoint } from '@/components/map';
import { AppText, Banner, Button, Card, CardSkeleton, ErrorState, Icon, Screen, StatusPill, TopRow } from '@/components/ui';
import { useI18n, useT } from '@/i18n';
import { etaText, timeAgo, truckLabel } from '@/i18n/labels';
import { useAuth } from '@/lib/auth';
import { useLiveTrack } from '@/lib/live';
import { colors, radius, space } from '@/theme';
import { PayDriverCard } from '../payments/FareCard';
import { mapPoints, shipmentText, stageTint, TripSteps } from '../trip/tripUi';
import { callPhone } from './TripCard';

/**
 * Supplier: Track Shipment, Blinkit / Ola-style. Full map with the moving truck (ETA bubble on it), the road route, pickup and
 * drop. The sheet shows status, arrival time, km left, when the truck last reported, driver, truck number and
 * Call Driver, then the trip steps and payment. Live over Socket.IO; reconnects when the network returns; the
 * truck disappears once the trip is completed (tracking stops on the server).
 *
 * Like Blinkit: the truck is drawn on the road (snapped to the route line), the blue line shows only the road still
 * ahead and shrinks as the truck moves, the road already covered fades to grey, and "Arriving in N min · By 5:42 PM"
 * counts down every few seconds between server updates.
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
  const now = useNow(10_000);
  const road = useMemo(() => onRoad(d), [d]);
  const updatedMs = d?.truck?.updatedAt ? new Date(d.truck.updatedAt).getTime() : null;
  const isStale = updatedMs != null && now - updatedMs > 5 * 60_000;
  const eta = useMemo(() => countdown(d, live.syncedAt, now, isStale), [d, live.syncedAt, now, isStale]);
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/home'));

  // Truck direction: GPS heading from the driver's phone, else from its last two positions, else the direction of
  // the road it is on (so a standing truck still points along the road, like a cab on Ola / Uber).
  const moved = useHeading(d?.truck, d?.truck?.heading);
  const heading = moved ?? road?.bearing ?? null;
  /** "Follow truck": the location button keeps the camera on the moving truck until the map is dragged. */
  const [followTruck, setFollowTruck] = useState(false);
  const points = useMemo<MapPoint[]>(() => {
    if (!d) return [];
    // Uber / Ola-style: the ETA sits on the stop the truck is heading to ("3 min" on the pickup pin), not on the
    // truck, so the pin stays visible even when the truck is right at it. The map fits the truck and that stop;
    // the other stop is still drawn but left out of the view.
    const moving = active && !!d.truck && d.tracking.live;
    const next = !moving ? null : d.stage === 'TO_PICKUP' ? 'pickup' : d.stage === 'TO_DROP' ? 'drop' : null;
    const etaLabel = eta ? (eta.now ? t('etaNow') : etaText(t, eta.minutes)) : undefined;
    return mapPoints(t, d).map((p): MapPoint => {
      if (p.kind === 'truck') return { ...p, ...(road?.truck ?? {}), heading };
      if (!next) return p;
      if (p.kind === next) return { ...p, label: etaLabel ? `${t(next === 'pickup' ? 'pickup' : 'drop')} · ${etaLabel}` : t(next === 'pickup' ? 'pickup' : 'drop'), darkLabel: true };
      return { ...p, fit: false };
    });
  }, [d, t, heading, road, eta, active]);

  // Ola-style: once the truck is live, only the road from the truck to its next stop (pickup, then drop), so the
  // map zooms in on the truck and you see it move. Before that (or without a position), the whole trip.
  const lines = useMemo<MapLine[]>(() => {
    if (!d) return [];
    const trip: MapLine = { key: 'trip', kind: 'main', encoded: d.route.polyline, from: d.pickup, to: d.drop };
    if (!active || !d.truck || !d.tracking.live) return [trip];
    const toPickup = d.phase === 'TO_PICKUP';
    const from = road?.truck ?? d.truck;
    const leg: MapLine = { key: 'leg', kind: 'main', encoded: road?.ahead ?? d.legPolyline, from, to: toPickup ? d.pickup : d.drop };
    // On the way to the drop, the road already covered stays on the map in grey. On the way to the pickup, the whole
    // trip is drawn faintly so the drop and the road ahead are in view when you zoom out.
    if (road?.done) return [{ key: 'done', kind: 'done', encoded: road.done }, leg];
    return toPickup && d.route.polyline ? [{ key: 'trip', kind: 'trip', encoded: d.route.polyline }, leg] : [leg];
  }, [d, active, road]);
  // Re-fit when the phase changes, the truck first appears, or the distance to the stop halves (so the map zooms in
  // step by step as the truck gets close, like Ola / Uber), never on every GPS fix (that would yank the map).
  const near = d?.truck && d.distanceLeftKm != null ? Math.ceil(Math.log2(Math.max(0.1, d.distanceLeftKm) * 10)) : '';
  const fitKey = d ? `${d.bookingId}:${d.phase}:${d.stage}:${d.truck ? 1 : 0}:${near}` : '';

  if (!d) {
    return (
      <Screen refreshing={false} onRefresh={live.refetch}>
        <TopRow back onBack={goBack} />
        {live.loading ? <CardSkeleton lines={4} /> : <ErrorState message={live.error ?? ''} onRetry={live.refetch} />}
      </Screen>
    );
  }

  const progress = d.phase === 'TO_DROP' && d.distanceLeftKm != null && d.route.distanceKm > 0 ? Math.min(1, Math.max(0, 1 - d.distanceLeftKm / d.route.distanceKm)) : null;
  const updated = updatedMs != null ? new Date(updatedMs) : null;
  const stale = isStale;
  const timeFmt = (x: Date) => x.toLocaleTimeString(lang === 'hi' ? 'hi-IN' : 'en-IN', { hour: 'numeric', minute: '2-digit' });
  const clock = updated ? timeFmt(updated) : null;
  const toPickup = d.phase === 'TO_PICKUP';
  const showEta = active && d.tracking.live && !!eta && d.distanceLeftKm != null;
  const big = !eta ? '' : eta.now ? t(toPickup ? 'reachingPickupNow' : 'arrivingNow') : t(toPickup ? 'reachPickupIn' : 'arrivingIn', { time: etaText(t, eta.minutes) });
  const liveOk = live.connected && live.online;
  const headline =
    !active ? shipmentText(t, d)
    : d.stage === 'TO_PICKUP' ? t('truckComing')
    : d.stage === 'LOADED' ? t('truckAtPickup')
    : d.stage === 'TO_DROP' ? t('truckOnWay')
    : shipmentText(t, d);
  // The fare moves to the top once it can be paid.
  const fareNow = d.stage === 'TO_DROP' || d.stage === 'COMPLETED';
  const pay = <PayDriverCard key="fare" bookingId={d.bookingId} stage={d.stage} />;
  const etaNote = d.etaSource === 'google' ? t('etaGoogle') : d.etaSource === 'road' ? t('etaRoad') : t('etaEstimateShort');

  return (
    <MapShell
      pinSummary
      map={(insets) => <GKMap
          fill
          points={points}
          lines={lines}
          fitKey={fitKey}
          maxFitZoom={17}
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
          {active && d.tracking.live ? <StatusPill label={liveOk ? t('liveNow') : t('reconnecting')} tint={liveOk ? 'green' : 'amber'} /> : null}
        </View>
      }
      summary={
        <View style={{ gap: space.md }}>
          {/* Ola / Uber-style: what is happening and when, with the minutes in a dark box on the right; then the
              driver, the number plate and a call button. Pinned at the top of the panel on a laptop. */}
          {showEta && eta ? (
            <View style={{ gap: space.sm }} accessibilityLiveRegion="polite">
              <View style={styles.etaRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="caption" color="textMuted" numberOfLines={1}>{headline}</AppText>
                  <AppText variant="h2" numberOfLines={2}>{big}</AppText>
                  <AppText variant="small" color="textMuted" numberOfLines={1}>
                    {eta.now ? t(toPickup ? 'almostAtPickup' : 'almostAtDrop') : `${t('arriveBy', { time: timeFmt(new Date(eta.arriveAt)) })} · ${t('kmAway', { n: d.distanceLeftKm! })}`}
                  </AppText>
                </View>
                <EtaBox minutes={eta.now ? null : eta.minutes} />
              </View>
              {progress != null ? (
                <View style={styles.bar}><View style={[styles.barFill, { width: `${Math.max(4, Math.round(progress * 100))}%` }]} /></View>
              ) : null}
            </View>
          ) : (
            <View style={styles.rowBetween}>
              <AppText variant="h3" style={{ flex: 1 }} numberOfLines={2}>{headline}</AppText>
              {!active ? <StatusPill label={shipmentText(t, d)} tint={d.status === 'CANCELLED' ? 'red' : stageTint[d.stage]} /> : null}
            </View>
          )}

          <View style={styles.driver}>
            <View style={styles.avatar}>
              <AppText variant="bodyStrong" color="primary">{initials(d.driver.name)}</AppText>
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <AppText variant="bodyStrong" numberOfLines={1}>{d.driver.name ?? t('driver')}</AppText>
              <View style={styles.plateRow}>
                {d.driver.vehicleNumber ? (
                  <View style={styles.plate}><AppText variant="smallStrong" style={styles.plateText}>{d.driver.vehicleNumber}</AppText></View>
                ) : null}
                {d.driver.truckType ? <AppText variant="caption" color="textMuted" numberOfLines={1}>{truckLabel(t, d.driver.truckType)}</AppText> : null}
              </View>
            </View>
            {active && d.driver.phone ? (
              <Pressable onPress={() => callPhone(d.driver.phone)} style={styles.call} accessibilityRole="button" accessibilityLabel={t('callDriver')}>
                <Icon name="phone" color="textInverse" />
              </Pressable>
            ) : null}
          </View>
        </View>
      }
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

      {fareNow ? pay : null}

      {active && d.tracking.live && (clock || d.truck?.nearCity) ? (
        <View style={{ gap: 2 }}>
          {clock ? <AppText variant="small" color={stale ? 'warning' : 'textMuted'}>{t('updatedAt', { time: clock, ago: timeAgo(t, d.truck?.updatedAt) })}</AppText> : null}
          {d.truck?.nearCity ? <AppText variant="small" color="textMuted">{t('nearCity', { city: d.truck.nearCity })}</AppText> : null}
          {d.etaMinutes != null ? <AppText variant="caption" color="textSubtle">{etaNote}</AppText> : null}
        </View>
      ) : null}

      {active && d.driver.phone ? <Button title={t('callDriver')} variant="success" iconLeft="phone" onPress={() => callPhone(d.driver.phone)} /> : null}

      {d.status !== 'CANCELLED' ? <TripSteps stage={d.stage} /> : null}
      <Card style={{ gap: space.sm }}>
        <Stop color={colors.success} label={t('pickup')} place={d.pickup} />
        <Stop color={colors.danger} label={t('destination')} place={d.drop} />
      </Card>
      {fareNow ? null : pay}
    </MapShell>
  );
}

/** The dark minutes box on the right of the ETA (like Ola / Uber): "12 / min", "2h 5m / left", or "Now". */
function EtaBox({ minutes }: { minutes: number | null }) {
  const t = useT();
  const h = minutes != null ? Math.floor(minutes / 60) : 0;
  const big = minutes == null ? t('etaNowShort') : h > 0 ? `${h}h ${minutes % 60}m` : String(minutes);
  return (
    <View style={styles.etaBox} accessible={false}>
      <AppText variant={h > 0 ? 'bodyStrong' : 'h2'} color="textInverse">{big}</AppText>
      {minutes != null && h === 0 ? <AppText variant="caption" color="textInverse" style={{ opacity: 0.8 }}>{t('minShort')}</AppText> : null}
    </View>
  );
}

function initials(name: string | null) {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return (parts.length ? parts.slice(0, 2).map((p) => p[0]!.toUpperCase()).join('') : '?');
}

function Stop({ color, label, place }: { color: string; label: string; place: { city: string; address: string } }) {
  return (
    <View style={styles.stop}>
      <View style={[styles.stopDot, { backgroundColor: color }]} />
      <View style={{ flex: 1 }}>
        <AppText variant="caption" color="textMuted">{label}</AppText>
        <AppText variant="bodyStrong" numberOfLines={1}>{place.city}</AppText>
        {place.address && place.address !== place.city ? <AppText variant="small" color="textMuted" numberOfLines={2}>{place.address}</AppText> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  back: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  bar: { height: 4, borderRadius: 2, backgroundColor: colors.canvas, overflow: 'hidden' },
  barFill: { height: 4, borderRadius: 2, backgroundColor: colors.primary },
  etaRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  etaBox: { minWidth: 64, paddingHorizontal: 10, paddingVertical: 8, borderRadius: radius.lg, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
  driver: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  plateRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  // Looks like an Indian number plate: white, black border, bold letters.
  plate: { borderWidth: 1.5, borderColor: colors.text, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1, backgroundColor: '#FFFFFF' },
  plateText: { letterSpacing: 1 },
  call: { width: 52, height: 52, borderRadius: radius.pill, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' },
  stop: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  stopDot: { width: 12, height: 12, borderRadius: 6, marginTop: 4 },
});

/** Re-renders every `ms` so the countdown moves between server updates. */
function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(iv);
  }, [ms]);
  return now;
}

/**
 * ETA counting down on this phone's clock: the server's minutes, less the time since this screen got them. While
 * the truck's GPS is stale it stops counting (it may be stuck), and it never goes below 1 min: the next update
 * corrects it. `now` = within 300 m or a minute of the stop.
 */
function countdown(d: TrackInfo | null, syncedAt: number | null, now: number, stale: boolean): { minutes: number; arriveAt: number; now: boolean } | null {
  if (!d || d.etaMinutes == null) return null;
  const base = syncedAt ?? now;
  const minutes = stale ? d.etaMinutes : Math.max(1, Math.ceil(d.etaMinutes - (now - base) / 60_000));
  const near = (d.distanceLeftKm != null && d.distanceLeftKm <= 0.3) || minutes <= 1;
  return { minutes, arriveAt: base + d.etaMinutes * 60_000, now: near };
}

/**
 * Truck on the road: snap the GPS position onto the road line to the next stop (a fix 20 m off the road would
 * otherwise sit in a field), cut that line at the truck so only the road ahead is blue, and, on the way to the drop,
 * the pickup → truck part of the trip route as the road already covered.
 */
function onRoad(d: TrackInfo | null): { truck: { lat: number; lng: number } | null; ahead: string | null; done: string | null; bearing: number | null } | null {
  if (!d?.truck || !d.tracking.live) return null;
  let truck: { lat: number; lng: number } | null = null;
  let ahead: string | null = null;
  let dir: number | null = null;
  if (d.legPolyline) {
    const path = decodePolyline(d.legPolyline);
    const s = snapToPath(path, d.truck);
    if (s && s.offM <= SNAP_MAX_OFF_M) {
      truck = s.point;
      const left = splitPathAt(path, s).left;
      ahead = encodePolyline(left);
      // Direction of the road just ahead (first point at least ~15 m on), for a truck that is standing still.
      const next = left.find((q) => Math.abs(q.lat - s.point.lat) + Math.abs(q.lng - s.point.lng) > 0.00015);
      if (next) dir = bearing(s.point, next);
    }
  }
  let done: string | null = null;
  if (d.phase === 'TO_DROP' && d.route.polyline) {
    const path = decodePolyline(d.route.polyline);
    const s = snapToPath(path, d.truck);
    // Long trip routes are simplified, so allow more room; this line is only a guide.
    if (s && s.offM <= 2000 && s.alongM > 50) done = encodePolyline([...splitPathAt(path, s).done, truck ?? d.truck]);
  }
  return { truck, ahead, done, bearing: dir };
}
