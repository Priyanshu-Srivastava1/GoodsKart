import type { TrackInfo, TripStage } from '@goodskart/shared-types';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { AppText, HeroCard, HeroChip, Icon } from '@/components/ui';
import type { MapPoint } from '@/components/map';
import { useT, type T } from '@/i18n';
import { etaText, timeAgo } from '@/i18n/labels';
import { colors, space, type Tint } from '@/theme';

export const stageTint: Record<TripStage, Tint> = { NOT_STARTED: 'amber', TO_PICKUP: 'blue', LOADED: 'violet', TO_DROP: 'blue', COMPLETED: 'green' };

/** Status words for both sides, from the trip stage (cancelled bookings have their own word). */
export function shipmentText(t: T, tr: Pick<TrackInfo, 'status' | 'stage'>) {
  if (tr.status === 'CANCELLED') return t('st_CANCELLED');
  return t(`stage_${tr.stage}`);
}

/** Opens turn-by-turn directions in Google Maps (app if installed, else the website). Changes nothing in GoodsKart. */
export function openNavigation(p: { lat: number; lng: number }) {
  const web = `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=driving`;
  if (Platform.OS === 'android') {
    void Linking.openURL(`google.navigation:q=${p.lat},${p.lng}&mode=d`).catch(() => Linking.openURL(web));
  } else {
    void Linking.openURL(web);
  }
}

export function mapPoints(t: T, tr: TrackInfo): MapPoint[] {
  return [
    { key: 'pickup', kind: 'pickup', lat: tr.pickup.lat, lng: tr.pickup.lng, title: `${t('pickup')}: ${tr.pickup.city}` },
    { key: 'drop', kind: 'drop', lat: tr.drop.lat, lng: tr.drop.lng, title: `${t('destination')}: ${tr.drop.city}` },
    ...(tr.truck ? [{ key: 'truck', kind: 'truck' as const, lat: tr.truck.lat, lng: tr.truck.lng, title: tr.driver.vehicleNumber ?? t('truck') }] : []),
  ];
}

const STEPS: { stage: TripStage; key: 'stepStart' | 'stepLoaded' | 'stepOnWay' | 'stepDelivered' }[] = [
  { stage: 'TO_PICKUP', key: 'stepStart' },
  { stage: 'LOADED', key: 'stepLoaded' },
  { stage: 'TO_DROP', key: 'stepOnWay' },
  { stage: 'COMPLETED', key: 'stepDelivered' },
];
const ORDER: TripStage[] = ['NOT_STARTED', 'TO_PICKUP', 'LOADED', 'TO_DROP', 'COMPLETED'];

/** Four small steps: Started · Loaded · On the way · Delivered. */
export function TripSteps({ stage }: { stage: TripStage }) {
  const t = useT();
  const at = ORDER.indexOf(stage);
  return (
    <View style={styles.steps} accessibilityRole="progressbar" accessibilityLabel={t(`stage_${stage}`)}>
      {STEPS.map((s, i) => {
        const done = ORDER.indexOf(s.stage) <= at;
        return (
          <View key={s.stage} style={styles.step}>
            <View style={styles.dotRow}>
              {i > 0 ? <View style={[styles.bar, done && styles.barOn]} /> : <View style={styles.barGap} />}
              <View style={[styles.dot, done && styles.dotOn]}>{done ? <Icon name="check" size={12} color="textInverse" /> : null}</View>
              {i < STEPS.length - 1 ? <View style={[styles.bar, ORDER.indexOf(STEPS[i + 1]!.stage) <= at && styles.barOn]} /> : <View style={styles.barGap} />}
            </View>
            <AppText variant="caption" color={done ? 'text' : 'textSubtle'} align="center" numberOfLines={1}>{t(s.key)}</AppText>
          </View>
        );
      })}
    </View>
  );
}

/** ETA card: big time, distance left, where the number comes from. */
export function EtaCard({ tr, forDriver }: { tr: TrackInfo; forDriver?: boolean }) {
  const t = useT();
  if (tr.etaMinutes == null || tr.distanceLeftKm == null) return null;
  const toPickup = tr.phase === 'TO_PICKUP';
  return (
    <HeroCard style={{ gap: 4 }}>
      <AppText variant="eyebrow" color="textInverseMuted">{toPickup ? (forDriver ? t('pickupIn') : t('reachesPickupIn')) : forDriver ? t('dropIn') : t('reachesIn')}</AppText>
      <AppText variant="display" color="textInverse">{etaText(t, tr.etaMinutes)}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs }}>
        <HeroChip icon="navigation" label={t('kmToGo', { n: tr.distanceLeftKm, place: toPickup ? tr.pickup.city : tr.drop.city })} />
      </View>
      <AppText variant="caption" color="textInverseMuted" style={{ marginTop: space.xs }}>{tr.etaSource === 'google' ? t('etaGoogle') : tr.etaSource === 'road' ? t('etaRoad') : t('etaEstimateShort')}</AppText>
    </HeroCard>
  );
}

/** "Truck near Lonavala · updated 2 min ago" (or why there is no position). */
export function TruckLine({ tr }: { tr: TrackInfo }) {
  const t = useT();
  if (!tr.tracking.live) return null;
  const text = tr.truck ? tr.truck.nearCity ? t('truckNear', { city: tr.truck.nearCity, time: timeAgo(t, tr.truck.updatedAt) }) : t('truckSeen', { time: timeAgo(t, tr.truck.updatedAt) }) : t('waitingForGps');
  return (
    <View style={styles.row}>
      <Icon name={tr.truck ? 'navigation' : 'loader'} color={tr.truck ? 'primary' : 'textMuted'} size={18} />
      <AppText variant="body" style={{ flex: 1 }}>{text}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  steps: { flexDirection: 'row' },
  step: { flex: 1, gap: 4 },
  dotRow: { flexDirection: 'row', alignItems: 'center' },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.border },
  barOn: { backgroundColor: colors.success },
  barGap: { flex: 1 },
  dot: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.canvas, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  dotOn: { backgroundColor: colors.success, borderColor: colors.success },
});
