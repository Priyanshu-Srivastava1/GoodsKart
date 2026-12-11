import type { LoadForDriver } from '@goodskart/shared-types';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { CityField } from '@/components/domain';
import { AppText, Button, CardSkeleton, EmptyState, ErrorState, PageTitle, Screen, Segmented } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { space } from '@/theme';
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
        <View style={{ gap: space.md }}>
          <CityField label={t('from')} city={from.city} state={from.state} placeholder={t('anyCity')} onChange={setFrom} />
          <CityField label={t('to')} city={to.city} state={to.state} placeholder={t('anyCity')} onChange={setTo} />
          {from.city || to.city ? <Button title={t('clear')} size="sm" variant="ghost" onPress={() => { setFrom({ city: '', state: '' }); setTo({ city: '', state: '' }); }} /> : null}
        </View>
      ) : null}
      <Segmented<Mode>
        value={mode === 'saved' || mode === 'offers' ? mode : mode}
        onChange={setMode}
        options={[{ value: 'return', label: t('returnLoads') }, { value: 'all', label: t('allLoads') }]}
      />
      <View style={{ flexDirection: 'row', gap: space.lg }}>
        <Pressable onPress={() => setMode(mode === 'saved' ? 'return' : 'saved')} hitSlop={10} accessibilityRole="button">
          <AppText variant="bodyStrong" color={mode === 'saved' ? 'primary' : 'textMuted'}>{`🔖 ${t('savedLoads')}`}</AppText>
        </Pressable>
        <Pressable onPress={() => setMode(mode === 'offers' ? 'return' : 'offers')} hitSlop={10} accessibilityRole="button">
          <AppText variant="bodyStrong" color={mode === 'offers' ? 'primary' : 'textMuted'}>{`✉ ${t('myOffers')}`}</AppText>
        </Pressable>
      </View>
      {mode === 'return' ? (
        <AppText variant="small" color="textMuted">{trip ? t('returnLoadsSub', { city: trip.drop.city }) : avail.data?.currentCity ? t('returnLoadsNoTrip') : t('setLocation')}</AppText>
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
