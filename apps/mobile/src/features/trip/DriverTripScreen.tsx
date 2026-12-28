import { ApiError } from '@goodskart/api-client';
import type { TripAction } from '@goodskart/shared-types';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { AppText, Banner, Button, Card, CardSkeleton, ErrorState, Icon, PageTitle, Screen, StatusPill, TopRow } from '@/components/ui';
import { GKMap } from '@/components/map';
import { useT } from '@/i18n';
import { timeAgo } from '@/i18n/labels';
import { api } from '@/lib/api';
import { useLiveTrack } from '@/lib/live';
import { backgroundSupported, sendFixNow, startSharing, stopSharing, useSharing } from '@/lib/trip-location';
import { errorMessage } from '@/lib/use-api';
import { colors, space } from '@/theme';
import { callPhone, ConfirmButton } from '../market/TripCard';
import { CollectFareCard } from '../payments/FareCard';
import { EtaCard, mapPoints, openNavigation, shipmentText, stageTint, TripSteps } from './tripUi';

/**
 * Driver trip: map, the next stop, and ONE big button for the next step
 * (Start Trip → Goods Loaded → Start Delivery → Complete Trip). Navigate opens Google Maps.
 */
export function DriverTripScreen() {
  const t = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const live = useLiveTrack(id);
  const sharing = useSharing();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  /** The server says the truck is not at the stop (km), or can't tell (km null): ask before going on. */
  const [away, setAway] = useState<{ action: 'LOADED' | 'COMPLETE'; km: number | null }>();
  /** Looking for a fresh position while the question above is open. */
  const [checking, setChecking] = useState(false);
  /** Goes up with every answer (and when the screen closes), so a late position check can't act on an old tap. */
  const turn = useRef(0);
  useEffect(() => () => void turn.current++, []);
  const tr = live.track;

  // Keep sharing while the trip is live (also after the app restarts); stop when it ends.
  useEffect(() => {
    if (!tr || !id) return;
    if (tr.tracking.live) void startSharing(id);
    else if (sharing.bookingId === id) void stopSharing();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tr?.tracking.live, id]);

  /**
   * The step is sent at once and judged by the position the server already has: a GPS fix can take many seconds, and
   * a driver who closes the page meanwhile would lose the step. Only when that position is not at the stop does the
   * phone look for a fresh one, with the question already on screen. If it shows the truck at the stop, the step goes
   * through by itself.
   */
  const act = async (action: TripAction, confirmAway = false, recheck = false) => {
    const mine = ++turn.current;
    setBusy(action);
    setError(undefined);
    setChecking(recheck);
    try {
      const next = await api.bookings.trip(id, action, confirmAway);
      setAway(undefined);
      live.setTrack(next);
      if (action === 'START') await startSharing(id);
      if (action === 'COMPLETE') await stopSharing();
    } catch (e) {
      if ((action === 'LOADED' || action === 'COMPLETE') && e instanceof ApiError && (e.code === 'TRUCK_FAR' || e.code === 'LOCATION_UNKNOWN')) {
        setAway({ action, km: e.details?.km ?? null });
        if (!recheck && turn.current === mine) {
          setChecking(true);
          void sendFixNow(id).then(() => {
            if (turn.current === mine) void act(action, false, true);
          });
        }
        return;
      }
      setAway(undefined);
      setError(errorMessage(e));
    } finally {
      if (recheck) setChecking(false);
      setBusy(undefined);
    }
  };
  const cancel = async () => {
    setBusy('CANCEL');
    try {
      await api.bookings.setStatus(id, 'CANCELLED');
      await stopSharing();
      await live.refetch();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  };

  if (live.loading && !tr) return <Screen><TopRow back onBack={() => router.back()} /><CardSkeleton lines={5} /></Screen>;
  if (!tr) return <Screen><TopRow back onBack={() => router.back()} /><ErrorState message={live.error ?? ''} onRetry={live.refetch} /></Screen>;

  const stage = tr.stage;
  const cancelled = tr.status === 'CANCELLED';
  const target = stage === 'NOT_STARTED' || stage === 'TO_PICKUP' ? tr.pickup : tr.drop;
  const title = cancelled ? t('st_CANCELLED') : stage === 'NOT_STARTED' ? t('tripReady') : stage === 'TO_PICKUP' ? t('goToPickup') : stage === 'LOADED' ? t('goodsOnTruck') : stage === 'TO_DROP' ? t('goToDrop') : t('tripDone');

  const asking = away && ((away.action === 'LOADED' && stage === 'TO_PICKUP') || (away.action === 'COMPLETE' && stage === 'TO_DROP')) ? away : null;
  const primary =
    cancelled ? null
    : asking ? <AwayCard action={asking.action} km={asking.km} busy={!!busy} checking={checking} onYes={() => act(asking.action, true)} onNo={() => { turn.current++; setChecking(false); setAway(undefined); }} />
    : stage === 'NOT_STARTED' ? <Button title={t('startTripBtn')} iconLeft="play" loading={busy === 'START'} onPress={() => act('START')} />
    : stage === 'TO_PICKUP' ? <Button title={t('goodsLoadedBtn')} iconLeft="package" loading={busy === 'LOADED'} onPress={() => act('LOADED')} />
    : stage === 'LOADED' ? <Button title={t('startDeliveryBtn')} iconLeft="truck" loading={busy === 'START_DELIVERY'} onPress={() => act('START_DELIVERY')} />
    : stage === 'TO_DROP' ? <ConfirmButton title={t('completeTripBtn')} size="md" variant="success" iconLeft="check-circle" loading={busy === 'COMPLETE'} onConfirm={() => act('COMPLETE')} />
    : null;

  return (
    <Screen refreshing={false} onRefresh={live.refetch}>
      <TopRow back onBack={() => (router.canGoBack() ? router.back() : router.replace('/trips'))} />
      <PageTitle eyebrow={tr.code} title={title} right={<StatusPill label={shipmentText(t, tr)} tint={cancelled ? 'red' : stageTint[stage]} />} />

      <GKMap
        points={mapPoints(t, tr)}
        height={220}
        fitKey={`${tr.phase}:${tr.truck ? 1 : 0}`}
        lines={tr.tracking.live && tr.truck
          ? [{ key: 'leg', kind: 'main', encoded: tr.legPolyline, from: tr.truck, to: target }]
          : [{ key: 'trip', kind: 'main', encoded: tr.route.polyline, from: tr.pickup, to: tr.drop }]}
      />
      {stage !== 'COMPLETED' && !cancelled ? <TripSteps stage={stage} /> : null}

      {stage === 'COMPLETED' ? (
        <>
          <Banner icon="check-circle" tint="green" title={t('tripDone')} message={t('trackingStopped')} />
          <CollectFareCard bookingId={id} stage={stage} />
        </>
      ) : cancelled ? (
        <Banner icon="x-circle" tint="red" title={t('st_CANCELLED')} />
      ) : (
        <>
          <Card style={{ gap: space.xs }}>
            <AppText variant="eyebrow" color={stage === 'NOT_STARTED' || stage === 'TO_PICKUP' ? 'success' : 'danger'}>{stage === 'NOT_STARTED' || stage === 'TO_PICKUP' ? t('pickup') : t('destination')}</AppText>
            <AppText variant="h2">{target.city}</AppText>
            <AppText variant="body" color="textMuted">{target.address}</AppText>
            {stage === 'NOT_STARTED' ? <AppText variant="small" color="textMuted">{t('routeKmTime', { km: tr.route.distanceKm, time: `${Math.floor(tr.route.durationMinutes / 60)}h ${tr.route.durationMinutes % 60}m` })}</AppText> : null}
          </Card>
          {/* While asking about the distance, the question takes the place of these so it is in view. */}
          {tr.tracking.live && !asking ? <EtaCard tr={tr} forDriver /> : null}
          {asking?.km != null ? null : tr.tracking.live ? <SharingLine bookingId={id} /> : <AppText variant="caption" color="textMuted" align="center">{t('startShares')}</AppText>}
          {primary}
          <CollectFareCard bookingId={id} stage={stage} />
          {/* Driver-friendly: one full-width button per job, never two squeezed side by side. */}
          <Button title={stage === 'NOT_STARTED' || stage === 'TO_PICKUP' ? t('navigatePickup') : t('navigateDrop')} variant="outline" iconLeft="navigation" onPress={() => openNavigation(target)} />
          {tr.supplier.phone ? <Button title={t('callSupplier')} variant="secondary" iconLeft="phone" onPress={() => callPhone(tr.supplier.phone)} /> : null}
          {stage === 'NOT_STARTED' || stage === 'TO_PICKUP' ? <ConfirmButton title={t('cancelTrip')} variant="ghost" iconLeft="x" loading={busy === 'CANCEL'} onConfirm={cancel} /> : null}
        </>
      )}
      {error ? <Banner icon="alert-circle" tint="red" failed title={error} /> : null}
    </Screen>
  );
}

/** The truck does not seem to be at the stop. GPS can be wrong, so the driver can still go on; the supplier is told. */
function AwayCard({ action, km, busy, checking, onYes, onNo }: { action: 'LOADED' | 'COMPLETE'; km: number | null; busy: boolean; checking: boolean; onYes: () => void; onNo: () => void }) {
  const t = useT();
  const loaded = action === 'LOADED';
  return (
    <Card style={{ gap: space.md, borderColor: colors.warning, backgroundColor: colors.warningSoft }}>
      <View style={{ gap: space.xs }}>
        <AppText variant="h3">{km == null ? t('awayUnknown') : t(loaded ? 'awayFromPickup' : 'awayFromDrop', { km })}</AppText>
        <AppText variant="body" color="textMuted">{t(loaded ? 'awayLoadedSub' : 'awayCompleteSub')}</AppText>
        {checking ? <AppText variant="caption" color="textMuted">{t('awayChecking')}</AppText> : null}
      </View>
      <Button title={t('awayNo')} disabled={busy} onPress={onNo} />
      <Button title={t(loaded ? 'awayLoadedYes' : 'awayCompleteYes')} variant="outline" loading={busy} onPress={onYes} />
    </Card>
  );
}

/** Is the phone sending its location? Says plainly when the app must stay open (Expo Go has no background location). */
function SharingLine({ bookingId }: { bookingId: string }) {
  const t = useT();
  const s = useSharing();
  if (s.problem === 'insecure') {
    return <Banner icon="lock" tint="amber" title={t('locationNeedsHttps')} message={t('locationNeedsHttpsSub')} />;
  }
  if (s.problem === 'denied') {
    return (
      <View style={{ gap: space.sm }}>
        <Banner icon="map-pin" tint="red" title={t('locationDenied')} message={t('locationDeniedSub')} />
        <Button title={t('allowLocation')} variant="secondary" size="md" iconLeft="map-pin" onPress={() => void startSharing(bookingId)} />
      </View>
    );
  }
  const on = s.bookingId === bookingId && s.mode !== 'off';
  // One clear thing for the driver: a green "live" strip when it works, one big button when it doesn't.
  if (!on) return <Button title={t('shareLocationBtn')} variant="success" iconLeft="map-pin" onPress={() => void startSharing(bookingId)} />;
  return (
    <View style={styles.liveBox}>
      <View style={styles.row}>
        <View style={[styles.liveDot, { backgroundColor: colors.success }]} />
        <View style={{ flex: 1 }}>
          <AppText variant="bodyStrong" color="success">{t('sharingBigOn')}</AppText>
          {s.lastSentAt ? <AppText variant="caption" color="textMuted">{t('sharingOnSent', { time: timeAgo(t, s.lastSentAt) })}</AppText> : null}
        </View>
        <Icon name="radio" size={20} color="success" />
      </View>
      {s.mode !== 'background' ? <AppText variant="caption" color="textMuted">{Platform.OS === 'web' ? t('keepOpenWeb') : backgroundSupported ? t('keepOpenNoBg') : t('keepOpenExpoGo')}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  liveDot: { width: 12, height: 12, borderRadius: 6 },
  liveBox: { gap: space.xs, padding: space.md, borderRadius: 14, backgroundColor: colors.successSoft },
});
