import { formatINR, type Address, type PlaceResult, type RoutePlan, type TruckSearchResult } from '@goodskart/shared-types';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { GKMap, MapShell, PlaceSearchField, type MapLine, type MapPoint } from '@/components/map';
import { AppText, Button, Icon, StatusPill, TextField } from '@/components/ui';
import { useI18n } from '@/i18n';
import { etaText } from '@/i18n/labels';
import { api } from '@/lib/api';
import { searchPlaces, placeDetails, reversePlace } from '@/lib/places';
import { useHere } from '@/lib/location';
import { errorMessage } from '@/lib/use-api';
import { colors, radius, space } from '@/theme';

export interface WhereValue {
  pickupAddress: string;
  pickupCity: string;
  pickupState: string;
  pickupPincode: string;
  pickupLat?: number;
  pickupLng?: number;
  dropAddress: string;
  dropCity: string;
  dropState: string;
  dropPincode: string;
  dropLat?: number;
  dropLng?: number;
}
type Side = 'pickup' | 'drop';

/** One map pin per city with the number of free trucks there (cities only: never a driver's exact position). */
function truckPins(trucks: TruckSearchResult[]): MapPoint[] {
  const byCity = new Map<string, { lat: number; lng: number; n: number; city: string }>();
  for (const x of trucks) {
    if (!x.approxLocation) continue;
    const k = `${x.approxLocation.lat},${x.approxLocation.lng}`;
    const c = byCity.get(k) ?? { ...x.approxLocation, n: 0, city: x.currentCity };
    c.n++;
    byCity.set(k, c);
  }
  return [...byCity.entries()].map(([k, c]) => ({ key: `trucks:${k}`, kind: 'truckApprox' as const, lat: c.lat, lng: c.lng, label: String(c.n), title: c.city }));
}

/**
 * Book a Truck / Post Goods, step 1, Ola-style: a big map, a floating pickup/drop search, tap the map to place a
 * point, the road route with distance and time (traffic-aware with Google), alternatives, tolls when Google has
 * them, and how many trucks are free near the pickup. Nothing here is invented: without Google keys the route is a
 * labelled straight-line estimate and the search uses the built-in city list.
 */
export function WhereOnMap({
  value,
  onChange,
  onNext,
  addresses,
  title,
  canGoBack,
  errors,
}: {
  value: WhereValue;
  onChange: (patch: Partial<WhereValue>) => void;
  onNext: (route: { distanceKm: number; durationMinutes: number; source: RoutePlan['source'] } | null) => void;
  addresses: Address[];
  title: string;
  canGoBack: boolean;
  errors: Record<string, string>;
}) {
  const { t, lang } = useI18n();
  const [active, setActive] = useState<Side>(value.pickupLat == null ? 'pickup' : 'drop');
  const [plan, setPlan] = useState<RoutePlan | null>(null);
  const [routeIdx, setRouteIdx] = useState(0);
  const [planError, setPlanError] = useState<string>();
  const [planning, setPlanning] = useState(false);
  const [trucks, setTrucks] = useState<TruckSearchResult[] | null>(null);
  const [tapping, setTapping] = useState(false);
  const [notice, setNotice] = useState<string>();
  const me = useHere();

  const pickup = value.pickupLat != null && value.pickupLng != null ? { lat: value.pickupLat, lng: value.pickupLng } : null;
  const drop = value.dropLat != null && value.dropLng != null ? { lat: value.dropLat, lng: value.dropLng } : null;

  const apply = (side: Side, p: PlaceResult) => {
    onChange({ [`${side}Address`]: p.address, [`${side}City`]: p.city, [`${side}State`]: p.state, [`${side}Pincode`]: p.pincode ?? '', [`${side}Lat`]: p.lat, [`${side}Lng`]: p.lng } as Partial<WhereValue>);
    setNotice(p.approximate ? t(p.source === 'places' ? 'approxArea' : 'approxPlace', { city: p.city }) : undefined);
    if (side === 'pickup' && drop == null) setActive('drop');
  };
  const applySaved = async (side: Side, a: Address) => {
    if (a.location) {
      onChange({ [`${side}Address`]: [a.line1, a.line2, a.landmark].filter(Boolean).join(', '), [`${side}City`]: a.city, [`${side}State`]: a.state, [`${side}Pincode`]: a.pincode, [`${side}Lat`]: a.location.lat, [`${side}Lng`]: a.location.lng } as Partial<WhereValue>);
      if (side === 'pickup' && drop == null) setActive('drop');
    } else {
      // Saved without a map point: search its city, then the user can tap the exact spot.
      try {
        const [s] = await searchPlaces({ input: a.city, lang });
        if (s) apply(side, { ...(await placeDetails(s.id, { lang })), address: [a.line1, a.line2, a.landmark].filter(Boolean).join(', '), pincode: a.pincode });
      } catch (e) {
        setNotice(errorMessage(e));
      }
    }
  };

  const useMyLocation = async (side: Side) => {
    const p = await me.locate();
    if (!p) return;
    try {
      apply(side, await reversePlace(p.lat, p.lng, lang));
    } catch (e) {
      setNotice(errorMessage(e));
    }
  };

  const onMapPress = async (p: { lat: number; lng: number }) => {
    setTapping(true);
    try {
      apply(active, await reversePlace(p.lat, p.lng, lang));
    } catch (e) {
      setNotice(errorMessage(e));
    } finally {
      setTapping(false);
    }
  };

  // Route whenever both points are set.
  const routeKey = pickup && drop ? `${pickup.lat},${pickup.lng}|${drop.lat},${drop.lng}` : '';
  useEffect(() => {
    if (!pickup || !drop) return void setPlan(null);
    let gone = false;
    setPlanning(true);
    setPlanError(undefined);
    api.maps
      .route({ origin: pickup, destination: drop, alternatives: true })
      .then((r) => !gone && (setPlan(r), setRouteIdx(0)))
      .catch((e) => !gone && setPlanError(errorMessage(e)))
      .finally(() => !gone && setPlanning(false));
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);

  // Free trucks near the pickup (verified drivers, available now).
  const truckKey = pickup ? `${pickup.lat.toFixed(3)},${pickup.lng.toFixed(3)}` : '';
  useEffect(() => {
    if (!pickup || !value.pickupCity) return void setTrucks(null);
    let gone = false;
    api.trucks
      .search({ city: value.pickupCity, state: value.pickupState, lat: pickup.lat, lng: pickup.lng, availability: 'available', radiusKm: 100, pageSize: 50 })
      .then((r) => !gone && setTrucks(r.items))
      .catch(() => !gone && setTrucks(null));
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [truckKey]);

  const route = plan?.routes[routeIdx] ?? null;
  const points = useMemo<MapPoint[]>(
    () => [
      ...(me.here ? [{ key: 'me', kind: 'me' as const, ...me.here }] : []),
      ...truckPins(trucks ?? []),
      ...(pickup ? [{ key: 'pickup', kind: 'pickup' as const, ...pickup, title: value.pickupAddress, onPress: () => setActive('pickup') }] : []),
      ...(drop ? [{ key: 'drop', kind: 'drop' as const, ...drop, title: value.dropAddress, label: route ? etaText(t, route.durationMinutes) : undefined, onPress: () => setActive('drop') }] : []),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [me.here, trucks, pickup?.lat, pickup?.lng, drop?.lat, drop?.lng, route, value.pickupAddress, value.dropAddress, t],
  );
  const lines = useMemo<MapLine[]>(() => {
    if (!pickup || !drop) return [];
    if (!plan) return [{ key: 'straight', kind: 'main', encoded: null, from: pickup, to: drop }];
    return plan.routes.map((r, i) => ({ key: `r${i}`, kind: i === routeIdx ? 'main' : 'alt', encoded: r.polyline, from: pickup, to: drop, onPress: () => setRouteIdx(i) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, routeIdx, routeKey]);

  const saved = (side: Side) => [
    { key: 'here', icon: 'crosshair' as const, title: t('useMyLocation'), onPress: () => useMyLocation(side) },
    ...addresses.map((a) => ({ key: a.id, icon: 'bookmark' as const, title: a.label, subtitle: `${a.line1}, ${a.city}`, onPress: () => applySaved(side, a) })),
  ];

  const free = trucks?.length ?? null;
  const ready = !!pickup && !!drop;
  const placeLine = (side: Side) => (value[`${side}Lat`] != null ? value[`${side}Address`] || `${value[`${side}City`]}` : '');

  return (
    <MapShell
      map={(insets) => <GKMap fill points={points} lines={lines} insets={insets} traffic onMapPress={onMapPress} onLocate={() => useMyLocation(active)} locating={me.locating || tapping} />}
      top={
        <>
          <View style={styles.titleRow}>
            {canGoBack ? (
              <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('back')}>
                <Icon name="arrow-left" />
              </Pressable>
            ) : null}
            <AppText variant="h3" style={{ flex: 1 }}>{title}</AppText>
            <AppText variant="caption" color="textMuted">{t('stepOf', { a: 1, b: 4 })}</AppText>
          </View>
          <PlaceSearchField dot="pickup" value={placeLine('pickup')} placeholder={t('searchPickup')} active={active === 'pickup'} onFocus={() => setActive('pickup')} onPick={(p) => apply('pickup', p)} near={me.here ?? drop} extra={saved('pickup')} />
          <PlaceSearchField dot="drop" value={placeLine('drop')} placeholder={t('searchDrop')} active={active === 'drop'} onFocus={() => setActive('drop')} onPick={(p) => apply('drop', p)} near={pickup ?? me.here} extra={saved('drop')} />
          <AppText variant="caption" color="textMuted">{active === 'pickup' ? t('tapMapPickup') : t('tapMapDrop')}</AppText>
        </>
      }
      summary={
        ready ? (
          planning && !plan ? (
            <AppText variant="body" color="textMuted">{t('findingRoute')}</AppText>
          ) : route ? (
            <View style={{ gap: 4 }}>
              <View style={styles.rowBetween}>
                <AppText variant="h1">{etaText(t, route.durationMinutes)}</AppText>
                <AppText variant="h2" color="primary">{t('km', { n: route.distanceKm })}</AppText>
              </View>
              <AppText variant="small" color="textMuted">
                {plan?.source === 'google'
                  ? route.staticDurationMinutes && route.staticDurationMinutes !== route.durationMinutes
                    ? t('withTrafficVs', { t: etaText(t, route.staticDurationMinutes) })
                    : t('withTraffic')
                  : t(plan?.source === 'road' ? 'roadRouteNote' : 'routeEstimateNote')}
              </AppText>
            </View>
          ) : planError ? (
            <AppText variant="small" color="danger">{planError}</AppText>
          ) : null
        ) : (
          <View style={styles.hint}>
            <Icon name="map-pin" color="primary" />
            <AppText variant="body" style={{ flex: 1 }}>{pickup ? t('setDropHint') : t('setPickupHint')}</AppText>
          </View>
        )
      }
      footer={<Button title={t('next')} iconRight="arrow-right" disabled={!ready} onPress={() => onNext(route ? { distanceKm: route.distanceKm, durationMinutes: route.durationMinutes, source: plan!.source } : null)} />}
    >
      {notice ? <AppText variant="small" color="warning">{notice}</AppText> : null}
      {me.problem ? <AppText variant="small" color="danger">{t(me.problem === 'denied' ? 'gpsDenied' : me.problem === 'insecure' ? 'gpsInsecure' : 'gpsUnavailable')}</AppText> : null}
      {plan && plan.routes.length > 1 ? (
        <View style={styles.alts}>
          {plan.routes.map((r, i) => (
            <Pressable key={i} onPress={() => setRouteIdx(i)} style={[styles.alt, i === routeIdx && styles.altOn]} accessibilityRole="button" accessibilityState={{ selected: i === routeIdx }}>
              <AppText variant="smallStrong" color={i === routeIdx ? 'primary' : 'text'}>{etaText(t, r.durationMinutes)}</AppText>
              <AppText variant="caption" color="textMuted" numberOfLines={1}>{`${t('km', { n: r.distanceKm })}${r.label ? ` · ${r.label}` : ''}`}</AppText>
            </Pressable>
          ))}
        </View>
      ) : null}
      {route && plan?.source === 'google' ? (
        <AppText variant="small" color="textMuted">{route.tolls ? t('tollsAbout', { amount: formatINR(route.tolls.amount) }) : t('tollsUnknown')}</AppText>
      ) : null}
      {pickup ? (
        <View style={styles.hint}>
          <Icon name="truck" color={free ? 'success' : 'textMuted'} size={18} />
          <AppText variant="small" style={{ flex: 1 }}>{free == null ? t('checkingTrucks') : free ? t('freeTrucksNear', { n: free }) : t('noFreeTrucksNear')}</AppText>
          {free ? <StatusPill label={t('verifiedBadge')} tint="green" /> : null}
        </View>
      ) : null}
      {pickup ? (
        <TextField label={t('pickupAddress')} placeholder={t('addressHint')} value={value.pickupAddress} onChangeText={(v) => onChange({ pickupAddress: v })} error={errors.pickupAddress} />
      ) : null}
      {drop ? (
        <TextField label={t('dropAddress')} placeholder={t('addressHint')} value={value.dropAddress} onChangeText={(v) => onChange({ dropAddress: v })} error={errors.dropAddress} />
      ) : null}
      {errors.pickupCity || errors.dropCity ? <AppText variant="small" color="danger">{errors.pickupCity || errors.dropCity}</AppText> : null}
    </MapShell>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rowBetween: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm },
  hint: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  alts: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  alt: { flexGrow: 1, flexBasis: 120, padding: space.sm, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, gap: 2 },
  altOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
});
