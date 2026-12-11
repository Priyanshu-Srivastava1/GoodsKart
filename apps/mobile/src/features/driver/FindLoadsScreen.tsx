import type { LoadForDriver } from '@goodskart/shared-types';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { CityField } from '@/components/domain';
import { AppText, Button, Card, CardSkeleton, EmptyState, ErrorState, Icon, PageTitle, Screen, Segmented, type IconName } from '@/components/ui';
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
  const [from, setFrom] = useState({ city: '', state: '' });
  const [to, setTo] = useState({ city: '', state: '' });

  const trip = trips.data?.items.find((b) => b.status === 'IN_TRANSIT') ?? trips.data?.items[0];
  // Return loads start where the current trip ends; without a trip, near the driver.
  const q =
    mode === 'return'
      ? trip
        ? { pickupCity: trip.drop.city, pickupState: trip.drop.state, sort: 'pickup' }
        : avail.data?.currentCity
          ? { radiusKm: '150', sort: 'nearest' }
          : { sort: 'newest' }
      : { pickupCity: from.city || undefined, pickupState: from.state || undefined, dropCity: to.city || undefined, dropState: to.state || undefined, sort: 'newest' };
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
      <PageTitle title={t('tabFindLoads')} />
      {mode === 'all' ? (
        <Card style={{ gap: space.md }}>
          <CityField label={t('from')} city={from.city} state={from.state} placeholder={t('anyCity')} onChange={setFrom} />
          <CityField label={t('to')} city={to.city} state={to.state} placeholder={t('anyCity')} onChange={setTo} />
          {from.city || to.city ? <Button title={t('clear')} size="sm" variant="ghost" iconLeft="x" onPress={() => { setFrom({ city: '', state: '' }); setTo({ city: '', state: '' }); }} /> : null}
        </Card>
      ) : null}
      <Segmented<Mode>
        value={mode === 'saved' || mode === 'offers' ? mode : mode}
        onChange={setMode}
        options={[{ value: 'return', label: t('returnLoads') }, { value: 'all', label: t('allLoads') }]}
      />
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <ToggleChip icon="bookmark" label={t('savedLoads')} on={mode === 'saved'} onPress={() => setMode(mode === 'saved' ? 'return' : 'saved')} />
        <ToggleChip icon="send" label={t('myOffers')} on={mode === 'offers'} onPress={() => setMode(mode === 'offers' ? 'return' : 'offers')} />
      </View>
      {mode === 'return' ? (
        <View style={styles.hint}>
          <Icon name="corner-up-left" size={16} color="primary" />
          <AppText variant="small" color="text" style={{ flex: 1 }}>{trip ? t('returnLoadsSub', { city: trip.drop.city }) : avail.data?.currentCity ? t('returnLoadsNoTrip') : t('setLocation')}</AppText>
        </View>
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
        items.map((l) => <SimpleLoadCard key={l.id} load={l} tag={mode === 'return' && trip ? t('nearDrop') : undefined} onPress={() => router.push(`/market/load/${l.id}`)} />)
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
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  hint: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.primarySoft },
});
