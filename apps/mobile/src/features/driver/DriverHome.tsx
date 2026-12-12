import { formatINR, type LoadForDriver, type PlaceResult, type ReturnLoad, type RoutePlan } from '@goodskart/shared-types';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { GKMap, MapShell, PlaceSearchField, useHeading, type MapLine, type MapPoint } from '@/components/map';
import { FilterChips } from '@/components/domain';
import { AppText, Banner, Button, Card, CardSkeleton, EmptyState, ErrorState, Icon, IconTile, RouteStack, SectionHeader, StatusPill } from '@/components/ui';
import { useI18n } from '@/i18n';
import { bookingStatusText, etaText, tonnes, truckLabel } from '@/i18n/labels';
import { api } from '@/lib/api';
import { reversePlace } from '@/lib/places';
import { useAuth } from '@/lib/auth';
import { useLiveLocation } from '@/lib/location';
import { errorMessage, useApi } from '@/lib/use-api';
import { colors, radius, space } from '@/theme';
import { KycBanner } from '../KycBanner';
import { bookingTint, SimpleLoadCard } from '../market/SimpleCards';
import { stageTint } from '../trip/tripUi';

/**
 * Driver home, Ola-style: a big map with the driver's GPS position, nearby loads (tap a pin), the active trip's
 * route, and a "Return loads" layer showing loads along the way back. The sheet keeps the online switch, my truck,
 * today's earnings, Find Loads, requests, the active trip and suggested loads.
 */
export function DriverHome() {
  const { t, lang } = useI18n();
  const { user, reload } = useAuth();
  const home = useApi(() => api.me.driverHome());
  const data = home.data;
  const trip = data?.activeTrips.find((b) => b.tripStage !== 'NOT_STARTED') ?? data?.activeTrips[0];
  // Return loads: open loads starting near where the current trip ends. Without a trip, loads near the driver.
  const ret = useApi<LoadForDriver[] | null>(
    async () => (trip ? (await api.market.list({ pickupCity: trip.drop.city, pickupState: trip.drop.state, fitsMyTrucks: 'true', sort: 'pickup', pageSize: 3 })).items : null),
    [trip?.id],
  );
  const [toggling, setToggling] = useState(false);
  const [toggleError, setToggleError] = useState<string>();
  const online = data?.isOnline ?? false;
  const truck = data?.vehicles.find((v) => v.isPrimary) ?? data?.vehicles[0];
  const requests = data?.loadRequests.filter((r) => r.status === 'PENDING') ?? [];
  const suggestions = (trip ? ret.data : data?.nearbyLoads)?.slice(0, 3) ?? [];

  // ---- map
  /** Live device GPS (display only). Starts by itself if location was allowed before, else on the location button. */
  const gps = useLiveLocation();
  const fix = gps.fix;
  const heading = useHeading(fix, fix?.heading);
  const [follow, setFollow] = useState(false);
  // Queries use the position rounded to ~1 km so a moving truck does not refetch on every GPS update.
  const qLat = fix ? Math.round(fix.lat * 100) / 100 : null;
  const qLng = fix ? Math.round(fix.lng * 100) / 100 : null;
  const [layer, setLayer] = useState<'near' | 'go' | 'return'>('near');
  const [routeId, setRouteId] = useState<string>('home');
  const [picked, setPicked] = useState<string | null>(null);
  const routes = useApi(() => api.me.routes());
  const near = useApi(
    () =>
      qLat != null && qLng != null
        ? api.market.list({ lat: qLat, lng: qLng, radiusKm: 150, sort: 'nearest', fitsMyTrucks: 'true', pageSize: 30 })
        : api.market.list({ sort: 'nearest', fitsMyTrucks: 'true', pageSize: 30 }),
    [qLat, qLng],
  );
  const back = useApi(
    async () =>
      layer !== 'return'
        ? null
        : api.market.returnLoads({
            ...(trip ? { bookingId: trip.id } : qLat != null && qLng != null ? { fromLat: qLat, fromLng: qLng } : {}),
            ...(routeId !== 'home' ? { routeId } : {}),
          }),
    [layer, routeId, trip?.id, qLat, qLng],
  );
  const tripTrack = useApi(async () => (trip ? api.bookings.track(trip.id) : null), [trip?.id]);

  // "Drive to": from GPS (or a chosen place) to a searched destination, real road route + loads on the way.
  const [goFrom, setGoFrom] = useState<PlaceResult | null>(null);
  const [goTo, setGoToRaw] = useState<PlaceResult | null>(null);
  // Choosing a destination shows the whole route, so stop following the truck.
  const setGoTo = (p: PlaceResult | null) => {
    setFollow(false);
    setGoToRaw(p);
  };
  const [plan, setPlan] = useState<RoutePlan | null>(null);
  const [routeIdx, setRouteIdx] = useState(0);
  const [planning, setPlanning] = useState(false);
  const [planError, setPlanError] = useState<string>();
  const origin = goFrom ?? (qLat != null && qLng != null ? { lat: qLat, lng: qLng } : null);
  const planKey = layer === 'go' && origin && goTo ? `${origin.lat.toFixed(2)},${origin.lng.toFixed(2)}|${goTo.lat},${goTo.lng}` : '';
  useEffect(() => {
    if (!planKey || !origin || !goTo) return void setPlan(null);
    let gone = false;
    setPlanning(true);
    setPlanError(undefined);
    api.maps
      .route({ origin: { lat: origin.lat, lng: origin.lng }, destination: { lat: goTo.lat, lng: goTo.lng }, alternatives: true })
      .then((r) => !gone && (setPlan(r), setRouteIdx(0)))
      .catch((e) => !gone && setPlanError(errorMessage(e)))
      .finally(() => !gone && setPlanning(false));
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey]);
  const onWay = useApi(
    async () => (planKey && origin && goTo ? api.market.returnLoads({ fromLat: origin.lat, fromLng: origin.lng, toLat: goTo.lat, toLng: goTo.lng }) : null),
    [planKey],
  );
  const goRoute = plan?.routes[routeIdx] ?? null;

  const where = fix ?? near.data?.location ?? null;
  const mapLoads: (LoadForDriver | ReturnLoad)[] = layer === 'return' ? (back.data?.items ?? []) : layer === 'go' ? (onWay.data?.items ?? []) : (near.data?.items ?? []);
  const sel = mapLoads.find((l) => l.id === picked) ?? null;
  const points = useMemo<MapPoint[]>(() => {
    const out: MapPoint[] = [];
    const tr = tripTrack.data;
    if (tr && layer !== 'go') {
      out.push({ key: 'pickup', kind: 'pickup', lat: tr.pickup.lat, lng: tr.pickup.lng, title: tr.pickup.city });
      out.push({ key: 'drop', kind: 'drop', lat: tr.drop.lat, lng: tr.drop.lng, title: tr.drop.city });
    }
    if (layer === 'return' && back.data) out.push({ key: 'home', kind: 'home', lat: back.data.to.lat, lng: back.data.to.lng, title: back.data.to.label });
    if (layer === 'go') {
      if (goFrom) out.push({ key: 'gofrom', kind: 'pickup', lat: goFrom.lat, lng: goFrom.lng, title: goFrom.address });
      if (goTo) out.push({ key: 'goto', kind: 'drop', lat: goTo.lat, lng: goTo.lng, title: goTo.address, label: goRoute ? etaText(t, goRoute.durationMinutes) : undefined });
    }
    for (const l of mapLoads) {
      out.push({
        key: `l:${l.id}`,
        kind: layer === 'near' ? 'load' : 'returnLoad',
        lat: l.pickup.lat,
        lng: l.pickup.lng,
        title: `${l.pickup.city} → ${l.drop.city}`,
        label: formatINR(l.offer, { compact: true }),
        selected: picked === l.id,
        onPress: () => {
          setFollow(false);
          setPicked(l.id);
        },
      });
    }
    // The selected load's delivery point, so its whole trip shows.
    if (sel) out.push({ key: 'seldrop', kind: 'drop', lat: sel.drop.lat, lng: sel.drop.lng, title: sel.drop.city });
    // The driver: own truck at the live GPS position (turns with the direction of travel); else last saved location.
    if (fix) out.push({ key: 'self', kind: 'truck', lat: fix.lat, lng: fix.lng, heading, title: truck?.registrationNumber ?? t('myTruck') });
    else if (where) out.push({ key: 'me', kind: 'me', lat: where.lat, lng: where.lng });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripTrack.data, back.data, near.data, onWay.data, layer, picked, fix, heading, where?.lat, where?.lng, goFrom, goTo, goRoute, truck?.registrationNumber, t]);
  const lines = useMemo<MapLine[]>(() => {
    const out: MapLine[] = [];
    const tr = tripTrack.data;
    if (tr && layer !== 'go') out.push({ key: 'trip', kind: 'main', encoded: tr.route.polyline, from: tr.pickup, to: tr.drop });
    if (layer === 'return' && back.data) out.push({ key: 'back', kind: 'corridor', encoded: back.data.corridor.polyline, from: back.data.from, to: back.data.to });
    if (layer === 'go' && origin && goTo) {
      if (!plan) out.push({ key: 'go', kind: 'main', encoded: null, from: origin, to: goTo });
      else plan.routes.forEach((r, i) => out.push({ key: `go${i}`, kind: i === routeIdx ? 'main' : 'alt', encoded: r.polyline, from: origin, to: goTo, onPress: () => setRouteIdx(i) }));
    }
    if (sel) out.push({ key: 'sel', kind: 'load', encoded: null, from: sel.pickup, to: sel.drop });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripTrack.data, back.data, layer, plan, routeIdx, planKey, sel?.id]);

  const locate = async () => {
    if (gps.status === 'on' && fix) return setFollow((f) => !f);
    if (await gps.start()) setFollow(true);
  };
  const onMapPress = async (p: { lat: number; lng: number }) => {
    if (picked) return setPicked(null);
    if (layer !== 'go') return;
    try {
      setGoTo(await reversePlace(p.lat, p.lng, lang));
    } catch (e) {
      setPlanError(errorMessage(e));
    }
  };
  const gpsLine = gps.problem
    ? { color: 'danger' as const, text: t(gps.problem === 'denied' ? 'gpsDenied' : gps.problem === 'insecure' ? 'gpsInsecure' : 'gpsUnavailable') }
    : gps.status === 'asking'
      ? { color: 'textMuted' as const, text: t('gpsAsking') }
      : gps.weak && fix?.accuracyM
        ? { color: 'warning' as const, text: t('gpsWeak', { m: Math.round(fix.accuracyM) }) }
        : gps.status === 'off'
          ? { color: 'textMuted' as const, text: t('gpsAsk') }
          : follow
            ? { color: 'textMuted' as const, text: t('followingYou') }
            : null;

  const toggle = async (next: boolean) => {
    if (!data) return;
    setToggling(true);
    setToggleError(undefined);
    try {
      const r = await api.me.setOnline(next);
      home.setData({ ...data, isOnline: r.isOnline });
      if (r.isOnline) void home.refetch();
    } catch (e) {
      setToggleError(errorMessage(e));
    } finally {
      setToggling(false);
    }
  };

  const layerError = layer === 'return' ? back.error : near.error;
  return (
    <MapShell
      bareTop={layer !== 'go'}
      map={(insets) => (
        <GKMap
          fill
          points={points}
          lines={lines}
          insets={insets}
          onLocate={() => void locate()}
          locating={gps.status === 'asking'}
          locateActive={follow && !!fix}
          follow={follow && fix ? { lat: fix.lat, lng: fix.lng } : null}
          onUserMove={() => setFollow(false)}
          onMapPress={(p) => void onMapPress(p)}
          fitKey={`${layer}:${routeId}:${tripTrack.data?.bookingId ?? ''}:${back.data?.items.length ?? 0}:${near.data?.items.length ?? 0}:${onWay.data?.items.length ?? 0}:${fix ? 1 : 0}:${planKey}:${plan?.routes.length ?? 0}:${picked ?? ''}`}
        />
      )}
      top={
        <>
          {layer !== 'go' ? (
            <View style={styles.searchRow}>
              <Pressable
                onPress={() => { setLayer('go'); setPicked(null); setFollow(false); }}
                style={styles.search}
                accessibilityRole="search"
                accessibilityLabel={t('whereDrive')}>
                <Icon name="search" size={19} color="textMuted" />
                <AppText variant="body" color="textMuted" numberOfLines={1} style={{ flex: 1 }}>{t('whereDrive')}</AppText>
              </Pressable>
              <Pressable onPress={() => router.push('/notifications')} style={styles.bell} accessibilityRole="button" accessibilityLabel={t('alerts')}>
                <Icon name="bell" size={20} />
              </Pressable>
            </View>
          ) : null}
          <FilterChips<'near' | 'go' | 'return'>
            required
            floating={layer !== 'go'}
            value={layer}
            onChange={(v) => {
              if (!v) return;
              setLayer(v);
              setPicked(null);
              setFollow(false);
            }}
            options={[
              { value: 'near', label: t('layerNearby'), icon: 'package' as const },
              { value: 'go', label: t('layerGo'), icon: 'navigation' as const },
              { value: 'return', label: t('layerReturn'), icon: 'corner-up-left' as const },
            ]}
          />
          {layer === 'go' ? (
            <>
              <PlaceSearchField
                dot="pickup"
                value={goFrom ? goFrom.address || goFrom.city : fix ? t('myLocationNow') : ''}
                placeholder={t('searchFrom')}
                onPick={setGoFrom}
                near={fix}
                extra={[{ key: 'gps', icon: 'crosshair' as const, title: t('myLocationNow'), onPress: () => { setGoFrom(null); void gps.start(); } }]}
              />
              <PlaceSearchField dot="drop" value={goTo ? goTo.address || goTo.city : ''} placeholder={t('searchTo')} active onPick={setGoTo} near={origin} />
            </>
          ) : null}
          {layer === 'return' ? (
            <FilterChips<string>
              required
              value={routeId}
              onChange={(v) => v && setRouteId(v)}
              options={[{ value: 'home', label: t('wayBackHome'), icon: 'home' as const }, ...(routes.data ?? []).map((r) => ({ value: r.id, label: `→ ${r.toCity}` }))]}
            />
          ) : null}
        </>
      }
      summary={
        <>
          {/* Online / offline: always in view, even with the sheet folded down (Rapido-style duty switch). */}
          <View style={styles.online}>
            <View style={[styles.statusDot, { backgroundColor: online ? colors.success : colors.borderStrong }, online && styles.statusDotOn]} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText variant="h3">{online ? t('youAreOnline') : t('youAreOffline')}</AppText>
              <AppText variant="caption" color="textMuted" numberOfLines={1}>{online ? t('onlineSub') : t('offlineSub')}</AppText>
            </View>
            <Button
              title={online ? t('goOffline') : t('goOnline')}
              variant={online ? 'secondary' : 'primary'}
              size="sm"
              fullWidth={false}
              iconLeft="power"
              loading={toggling}
              disabled={home.loading || !data}
              onPress={() => void toggle(!online)}
            />
          </View>
          {toggleError ? <Banner icon="alert-circle" tint="red" title={toggleError} /> : null}
          {sel ? (
            <Card tone="highlight" style={{ gap: space.xs }} onPress={() => router.push(`/market/load/${sel.id}`)}>
              <View style={styles.rowBetween}>
                <AppText variant="h3" style={{ flex: 1 }} numberOfLines={1}>{`${sel.pickup.city} → ${sel.drop.city}`}</AppText>
                <View style={styles.price}><AppText variant="bodyStrong" color="success">{formatINR(sel.offer)}</AppText></View>
              </View>
              <AppText variant="small" color="textMuted">
                {[tonnes(t, sel.weightTonnes), t('km', { n: sel.distanceKm }), 'detourKm' in sel ? t('detourKm', { n: (sel as ReturnLoad).detourKm }) : sel.distanceFromYouKm != null ? t('awayKm', { n: sel.distanceFromYouKm }) : null].filter(Boolean).join(' · ')}
              </AppText>
              <AppText variant="bodyStrong" color="primary">{`${t('viewLoad')} ›`}</AppText>
            </Card>
          ) : layer === 'go' ? (
            !goTo ? (
              <AppText variant="small" color="textMuted">{t('goHint')}</AppText>
            ) : !origin ? (
              <AppText variant="small" color="warning">{t('goNeedsStart')}</AppText>
            ) : planning && !plan ? (
              <AppText variant="body" color="textMuted">{t('findingRoute')}</AppText>
            ) : goRoute ? (
              <View style={{ gap: 4 }}>
                <View style={styles.rowBetween}>
                  <AppText variant="h1">{etaText(t, goRoute.durationMinutes)}</AppText>
                  <AppText variant="h2" color="primary">{t('km', { n: goRoute.distanceKm })}</AppText>
                </View>
                <AppText variant="small" color="textMuted" numberOfLines={1}>{`→ ${goTo.address || goTo.city}`}</AppText>
                <AppText variant="small" color="textMuted">
                  {plan?.source === 'google'
                    ? goRoute.staticDurationMinutes && goRoute.staticDurationMinutes !== goRoute.durationMinutes
                      ? t('withTrafficVs', { t: etaText(t, goRoute.staticDurationMinutes) })
                      : t('withTraffic')
                    : t('routeEstimateNote')}
                </AppText>
                {plan && plan.routes.length > 1 ? (
                  <View style={styles.alts}>
                    {plan.routes.map((r, i) => (
                      <Pressable key={i} onPress={() => setRouteIdx(i)} style={[styles.alt, i === routeIdx && styles.altOn]} accessibilityRole="button" accessibilityState={{ selected: i === routeIdx }}>
                        <AppText variant="smallStrong" color={i === routeIdx ? 'primary' : 'text'}>{etaText(t, r.durationMinutes)}</AppText>
                        <AppText variant="caption" color="textMuted" numberOfLines={1}>{t('km', { n: r.distanceKm })}</AppText>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
                {onWay.data ? <AppText variant="small" color="textMuted">{t('loadsOnWay', { n: onWay.data.items.length, km: onWay.data.corridorKm })}</AppText> : null}
                {onWay.error ? <AppText variant="small" color="danger">{onWay.error}</AppText> : null}
              </View>
            ) : planError ? (
              <AppText variant="small" color="danger">{planError}</AppText>
            ) : null
          ) : layer === 'return' && back.data ? (
            <AppText variant="small" color="textMuted">
              {t('returnLayerSub', { from: back.data.from.label, to: back.data.to.label, n: back.data.items.length, km: back.data.corridorKm })}
              {back.data.corridor.source === 'estimate' ? ` ${t('straightLineNote')}` : ''}
            </AppText>
          ) : layer === 'near' && near.data && !where ? (
            <AppText variant="small" color="textMuted">{t('shareLocationForNear')}</AppText>
          ) : null}
          {layerError ? <AppText variant="small" color="danger">{layerError}</AppText> : null}
          {gpsLine ? <AppText variant="small" color={gpsLine.color}>{gpsLine.text}</AppText> : null}
          {Platform.OS === 'web' && layer === 'go' && fix ? <AppText variant="caption" color="textMuted">{t('gpsWebNote')}</AppText> : null}
        </>
      }
    >
      {home.loading ? (
        <CardSkeleton lines={2} />
      ) : home.error ? (
        <ErrorState message={home.error} onRetry={home.refetch} />
      ) : data ? (
        <>
          {/* Today at a glance: one surface, two numbers. */}
          <View style={styles.stats}>
            <View style={styles.stat}>
              <AppText variant="caption" color="textMuted" numberOfLines={1}>{t('todaysEarnings')}</AppText>
              <AppText variant="h2" numberOfLines={1} adjustsFontSizeToFit>{formatINR(data.earnings.today)}</AppText>
              <AppText variant="caption" color="success" numberOfLines={1}>{t('thisMonth', { amount: formatINR(data.earnings.thisMonth, { compact: true }) })}</AppText>
            </View>
            <View style={styles.statLine} />
            <Pressable style={styles.stat} onPress={() => { setLayer('near'); setPicked(null); }} accessibilityRole="button">
              <AppText variant="caption" color="textMuted" numberOfLines={1}>{t('loadsNearby')}</AppText>
              <AppText variant="h2" numberOfLines={1} adjustsFontSizeToFit>{near.data ? String(near.data.items.length) : '—'}</AppText>
              <AppText variant="caption" color="textMuted" numberOfLines={1}>{fix ? t('withinKm', { n: 150 }) : t('loadsNearYou')}</AppText>
            </Pressable>
          </View>
          {/* Dark strip: the first suggested load and the way into the marketplace. */}
          <Pressable style={({ pressed }) => [styles.strip, pressed && styles.pressed]} onPress={() => router.push(suggestions[0] ? `/market/load/${suggestions[0].id}` : '/loads')} accessibilityRole="button">
            <View style={{ flex: 1, gap: 6, minWidth: 0 }}>
              <View style={styles.stripTag}>
                <AppText variant="caption" color="success" style={{ fontWeight: '700' }} numberOfLines={1}>{trip ? t('returnLoadsForYou') : t('loadsNearYou')}</AppText>
              </View>
              <AppText variant="bodyStrong" color="textInverse" numberOfLines={1}>
                {suggestions[0] ? `${suggestions[0].pickup.city} → ${suggestions[0].drop.city}` : t('findLoads')}
              </AppText>
            </View>
            {suggestions[0] ? <AppText variant="h3" color="textInverse">{formatINR(suggestions[0].offer, { compact: true })}</AppText> : null}
            <View style={styles.stripGo}><Icon name="arrow-right" size={18} color="textInverse" /></View>
          </Pressable>
          {/* Quick actions: real places in the app, one tap each. */}
          <View style={styles.quick}>
            {[
              { icon: 'search' as const, label: t('tabFindLoads'), to: '/loads' },
              { icon: 'truck' as const, label: t('tabMyTrips'), to: '/trips' },
              { icon: 'clipboard' as const, label: t('myTruck'), to: '/account/vehicles' },
              { icon: 'map-pin' as const, label: t('myRoutesShort'), to: '/account/availability' },
            ].map((q) => (
              <Pressable key={q.to} onPress={() => router.push(q.to as never)} style={({ pressed }) => [styles.quickItem, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={q.label}>
                <View style={styles.quickIcon}><Icon name={q.icon} size={20} color="text" /></View>
                <AppText variant="caption" color="text" numberOfLines={1} align="center">{q.label}</AppText>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
      <KycBanner status={user?.kycStatus} role="DRIVER" />

      {requests.length ? (
        <Pressable onPress={() => router.push(`/market/load/${requests[0]!.loadId}`)} accessibilityRole="button">
          <Banner icon="star" tint="blue" title={requests.length === 1 ? t('oneRequestForYou') : t('requestsForYou', { n: requests.length })} />
        </Pressable>
      ) : null}

      {trip ? (
        <Card style={styles.trip} onPress={() => router.push(`/market/trip/${trip.id}`)}>
          <View style={styles.rowBetween}>
            <View style={styles.tripTag}>
              <View style={styles.liveDot} />
              <AppText variant="eyebrow" color="primary">{t('activeTrip')}</AppText>
            </View>
            <StatusPill label={trip.tripStage === 'NOT_STARTED' ? bookingStatusText(t, trip.status) : t(`stage_${trip.tripStage}`)} tint={trip.tripStage === 'NOT_STARTED' ? bookingTint[trip.status] : stageTint[trip.tripStage]} />
          </View>
          <RouteStack from={trip.pickup.city} to={trip.drop.city} />
          <View style={styles.tripMeta}>
            <AppText variant="small" color="textMuted" style={{ flex: 1 }}>{tonnes(t, trip.weightTonnes)}</AppText>
            <AppText variant="h3">{formatINR(trip.fare)}</AppText>
          </View>
          <Button
            title={trip.tripStage === 'NOT_STARTED' ? t('startTripBtn') : t('openTrip')}
            iconLeft={trip.tripStage === 'NOT_STARTED' ? 'play' : 'navigation'}
            size="md"
            onPress={() => router.push(`/market/trip/${trip.id}`)}
          />
        </Card>
      ) : null}

      {data ? (
        <>
          <SectionHeader title={trip ? t('returnLoadsForYou') : t('loadsNearYou')} action={t('seeAll')} onAction={() => router.push('/loads')} />
          {trip ? <AppText variant="small" color="textMuted">{t('returnLoadsSub', { city: trip.drop.city })}</AppText> : null}
          {!online && !trip ? (
            <EmptyState icon="moon" tint="violet" title={t('youAreOffline')} message={t('goOnlineFirst')} />
          ) : (trip ? ret.loading : false) ? (
            <CardSkeleton />
          ) : suggestions.length === 0 ? (
            <EmptyState icon="search" title={t('noLoads')} message={t('noReturnLoads')} />
          ) : (
            suggestions.map((l) => <SimpleLoadCard key={l.id} load={l} tag={trip ? t('nearDrop') : undefined} onPress={() => router.push(`/market/load/${l.id}`)} />)
          )}
        </>
      ) : null}
      <Button title={t('refresh')} variant="secondary" size="md" iconLeft="refresh-cw" loading={home.refreshing} onPress={() => { void reload(); void home.refetch(); void ret.refetch(); void near.refetch(); void back.refetch(); void onWay.refetch(); }} />
    </MapShell>
  );
}

const floatShadow = { shadowColor: '#0C1B3D', shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 4 }, elevation: 6 };
const styles = StyleSheet.create({
  stats: { flexDirection: 'row', backgroundColor: colors.background, borderRadius: radius.xl, paddingVertical: space.md },
  stat: { flex: 1, paddingHorizontal: space.lg, gap: 2, minWidth: 0 },
  statLine: { width: 1, backgroundColor: colors.border, marginVertical: 4 },
  stripGo: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.9, transform: [{ scale: 0.98 }] },
  quick: { flexDirection: 'row', gap: space.sm },
  quickItem: { flex: 1, alignItems: 'center', gap: 6, minWidth: 0 },
  quickIcon: { width: 52, height: 52, borderRadius: 16, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  online: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.xs },
  statusDot: { width: 12, height: 12, borderRadius: 6 },
  statusDotOn: { shadowColor: colors.success, shadowOpacity: 0.6, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } },
  searchRow: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 52, paddingHorizontal: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, ...floatShadow },
  bell: { width: 52, height: 52, borderRadius: radius.lg, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', ...floatShadow },
  strip: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.navy, borderRadius: radius.xl, padding: space.lg },
  stripTag: { alignSelf: 'flex-start', backgroundColor: colors.successSoft, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 },
  truckRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  tile: { flex: 1, gap: 2, minWidth: 0, padding: space.md },
  tileHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: 2 },
  tiles: { flexDirection: 'row', gap: space.sm },
  price: { backgroundColor: colors.successSoft, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  trip: { gap: space.md, borderColor: colors.primaryTint, borderWidth: 1.5 },
  tripTag: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
  tripMeta: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  alts: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  alt: { flexGrow: 1, flexBasis: 90, padding: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff' },
  altOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
});
