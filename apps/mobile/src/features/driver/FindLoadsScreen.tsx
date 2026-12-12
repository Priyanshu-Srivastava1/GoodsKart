import type { LoadForDriver } from '@goodskart/shared-types';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { CityField, FilterChips } from '@/components/domain';
import { AppText, Button, Card, CardSkeleton, EmptyState, ErrorState, Icon, Screen, Segmented, type IconName } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { colors, radius, space } from '@/theme';
import { usePaged } from '../market/usePaged';
import { SimpleLoadCard } from '../market/SimpleCards';

type Mode = 'return' | 'all' | 'saved' | 'offers';

/** Find Loads: From / To, Return loads or All loads, simple cards. Saved and My offers are one tap away. */
export function FindLoadsScreen() {
  const t = useT();
  // "All loads" starts at Anywhere so the driver always sees every load that fits; From / To narrow it down.
  const avail = useApi(() => api.me.availability());
  const trips = useApi(() => api.me.bookings({ scope: 'active', pageSize: 5 }));
  const [mode, setMode] = useState<Mode>('return');
  const [sort, setSort] = useState<'newest' | 'nearest' | 'pickup' | 'offer'>('newest');
  const [from, setFrom] = useState({ city: '', state: '' });
  const [to, setTo] = useState({ city: '', state: '' });
  // The From / To boxes are drafts; "Search loads" applies them.
  const [dFrom, setDFrom] = useState({ city: '', state: '' });
  const [dTo, setDTo] = useState({ city: '', state: '' });

  const trip = trips.data?.items.find((b) => b.status === 'IN_TRANSIT') ?? trips.data?.items[0];
  // Return loads start where the current trip ends; without a trip, near the driver.
  const q =
    mode === 'return'
      ? trip
        ? { pickupCity: trip.drop.city, pickupState: trip.drop.state, sort: 'pickup' }
        : avail.data?.currentCity
          ? { radiusKm: '150', sort: 'nearest' }
          : { sort: 'newest' }
      : { pickupCity: from.city || undefined, pickupState: from.state || undefined, dropCity: to.city || undefined, dropState: to.state || undefined, sort };
  const ready = !avail.loading && !trips.loading;
  const list = usePaged(
    (page) => (ready && (mode === 'return' || mode === 'all') ? api.market.list({ ...q, fitsMyTrucks: 'true', page, pageSize: 10 }) : Promise.resolve({ items: [] as LoadForDriver[], total: 0, page: 1, pageSize: 10, location: null })),
    JSON.stringify({ mode, q, ready }),
  );
  const side = useApi<LoadForDriver[]>(() => (mode === 'saved' ? api.market.saved() : mode === 'offers' ? api.market.quoted() : Promise.resolve([])), [mode]);
  const loading = mode === 'saved' || mode === 'offers' ? side.loading : list.loading || !ready;
  const error = mode === 'saved' || mode === 'offers' ? side.error : list.error;
  const items = mode === 'saved' || mode === 'offers' ? (side.data ?? []) : list.items;

  return (
    <Screen refreshing={list.refreshing} onRefresh={() => { void list.refetch(); void side.refetch(); }}>
      <View style={styles.head}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="caption" color="primary" style={styles.eyebrow}>{t('marketplace')}</AppText>
          <AppText variant="h1" accessibilityRole="header">{t('findRightLoad')}</AppText>
        </View>
        <Button title={t('mapView')} size="sm" variant="secondary" iconLeft="map-pin" fullWidth={false} onPress={() => router.push('/home')} />
      </View>
      <Card style={{ gap: space.sm }}>
        <View style={styles.cities}>
          <View style={styles.city}><CityField dot="from" label={t('from')} city={dFrom.city} state={dFrom.state} placeholder={t('pickupCity')} onChange={setDFrom} /></View>
          <View style={styles.city}><CityField dot="to" label={t('to')} city={dTo.city} state={dTo.state} placeholder={t('dropCity')} onChange={setDTo} /></View>
        </View>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {dFrom.city || dTo.city ? (
            <Button title={t('clear')} size="md" variant="secondary" iconLeft="x" fullWidth={false} onPress={() => { setDFrom({ city: '', state: '' }); setDTo({ city: '', state: '' }); setFrom({ city: '', state: '' }); setTo({ city: '', state: '' }); }} />
          ) : null}
          <View style={{ flex: 1 }}>
            <Button title={t('searchLoads')} size="md" iconLeft="search" onPress={() => { setFrom(dFrom); setTo(dTo); setMode('all'); }} />
          </View>
        </View>
      </Card>
      <Segmented<Mode>
        value={mode}
        onChange={setMode}
        options={[
          { value: 'return', label: t('returnLoads'), count: mode === 'return' && !loading ? list.total : undefined },
          { value: 'all', label: t('allLoads'), count: mode === 'all' && !loading ? list.total : undefined },
        ]}
      />
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <ToggleChip icon="bookmark" label={t('savedLoads')} on={mode === 'saved'} onPress={() => setMode(mode === 'saved' ? 'return' : 'saved')} />
        <ToggleChip icon="send" label={t('myOffers')} on={mode === 'offers'} onPress={() => setMode(mode === 'offers' ? 'return' : 'offers')} />
      </View>
      {mode === 'all' ? (
        <FilterChips<'newest' | 'nearest' | 'pickup' | 'offer'>
          required
          value={sort}
          onChange={(v) => v && setSort(v)}
          options={[
            { value: 'newest', label: t('sortNewest'), icon: 'clock' as const },
            ...(avail.data?.currentCity ? [{ value: 'nearest' as const, label: t('sortNearest'), icon: 'navigation' as const }] : []),
            { value: 'pickup', label: t('sortPickup'), icon: 'calendar' as const },
            { value: 'offer', label: t('sortOffer'), icon: 'trending-up' as const },
          ]}
        />
      ) : null}
      {mode === 'return' ? (
        <View style={styles.hint}>
          <Icon name="corner-up-left" size={16} color="primary" />
          <AppText variant="small" color="text" style={{ flex: 1 }}>{trip ? t('returnLoadsSub', { city: trip.drop.city }) : avail.data?.currentCity ? t('returnLoadsNoTrip') : t('setLocation')}</AppText>
        </View>
      ) : null}
      {(mode === 'return' || mode === 'all') && !loading && !error && list.total > 0 ? (
        <AppText variant="small" color="textMuted">
          <AppText variant="smallStrong" color="text">{String(list.total)}</AppText>
          {` ${list.total === 1 ? t('loadMatchTail') : t('loadsMatchTail')}`}
        </AppText>
      ) : null}
      {loading ? (
        <CardSkeleton />
      ) : error ? (
        <ErrorState message={error} onRetry={() => { void list.refetch(); void side.refetch(); }} />
      ) : items.length === 0 ? (
        mode === 'return' ? (
          // Nothing on the way back: one tap to every open load, instead of a dead end.
          <EmptyState icon="search" title={t('noReturnTitle')} message={t('noReturnLoadsSub')} actionLabel={t('seeAllLoads')} onAction={() => setMode('all')} />
        ) : (
          <EmptyState icon="search" title={t('noLoads')} message={mode === 'all' ? t('noLoadsSub') : t('noLoadsHere')} />
        )
      ) : (
        items.map((l) => <SimpleLoadCard key={l.id} load={l} tag={mode === 'return' && trip ? t('nearDrop') : undefined} onPress={() => router.push(`/market/load/${l.id}`)} onOffer={l.status === 'OPEN' ? () => router.push(`/market/load/${l.id}?offer=1`) : undefined} />)
      )}
      {(mode === 'return' || mode === 'all') && list.hasMore ? <Button title={t('loadMore')} variant="secondary" size="md" loading={list.loadingMore} onPress={list.loadMore} /> : null}
    </Screen>
  );
}

/** Pill that switches a list on and off (Saved, My offers). */
function ToggleChip({ icon, label, on, onPress }: { icon: IconName; label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={[styles.chip, on && styles.chipOn]}>
      <Icon name={icon} size={15} color={on ? 'textInverse' : 'primary'} />
      <AppText variant="smallStrong" color={on ? 'textInverse' : 'text'}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cities: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  city: { flexGrow: 1, flexBasis: 220, minWidth: 0 },
  head: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  eyebrow: { fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  hint: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.primarySoft },
});
