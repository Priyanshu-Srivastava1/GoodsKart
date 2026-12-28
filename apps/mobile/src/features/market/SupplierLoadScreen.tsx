import { formatINR, type SupplierLoadDetail } from '@goodskart/shared-types';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { PhotoStrip } from '@/components/domain';
import { AppText, Banner, Button, Card, CardSkeleton, EmptyState, ErrorState, PageTitle, Screen, SectionHeader, StatusPill, TopRow } from '@/components/ui';
import { useT } from '@/i18n';
import { inviteText, loadStatusText, tonnes, truckLabel } from '@/i18n/labels';
import { api } from '@/lib/api';
import { pickImages } from '@/lib/pick-image';
import { errorMessage, useApi } from '@/lib/use-api';
import { space } from '@/theme';
import { LoadDetails, QuoteRow } from './LoadDetails';
import { loadTint } from './SimpleCards';
import { ConfirmButton, TripCard } from './TripCard';

/** Supplier: one posted load. Offers first (accept / decline), then trucks asked, the booking, photos and details. */
export function SupplierLoadScreen() {
  const t = useT();
  const { id, photoError, posted } = useLocalSearchParams<{ id: string; photoError?: string; posted?: string }>();
  const q = useApi(() => api.loads.mineDetail(id), [id]);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string | undefined>(photoError ? t('photosFailed') : undefined);

  const run = async (key: string, fn: () => Promise<SupplierLoadDetail | unknown>) => {
    setBusy(key);
    setError(undefined);
    try {
      const r = await fn();
      if (r && typeof r === 'object' && 'quotes' in r) q.setData(r as SupplierLoadDetail);
      else await q.refetch();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  };

  const addPhotos = async () => {
    const picked = await pickImages(true);
    if (!picked.length) return;
    await run('photo', async () => {
      for (const p of picked) await api.loads.addPhoto(id, p.file);
    });
  };

  const l = q.data;
  // Once booked, the price is what was agreed with the driver, not what was first asked.
  const agreed = l?.status === 'BOOKED' ? l.booking?.fare : undefined;
  const pending = (l?.quotes.filter((x) => x.status === 'PENDING') ?? []).slice().sort((a, b) => a.amount - b.amount);
  // Compare offers side by side: only real facts from the offers themselves.
  const lowest = pending.length > 1 ? pending[0]!.id : undefined;
  const rated = pending.filter((x) => x.driver.rating != null);
  const topRated = rated.length > 1 ? rated.reduce((a, b) => ((b.driver.rating ?? 0) > (a.driver.rating ?? 0) ? b : a)).id : undefined;
  const badgesFor = (id: string) => [id === lowest ? t('lowestPrice') : null, id === topRated ? t('topRated') : null].filter((x): x is string => !!x);
  const closed = l?.quotes.filter((x) => x.status !== 'PENDING') ?? [];
  const closedText = (s: string) => (s === 'ACCEPTED' ? t('offerAccepted') : s === 'DECLINED' ? t('offerDeclined') : t('offerWithdrawn'));

  return (
    <Screen refreshing={q.refreshing} onRefresh={q.refetch}>
      <TopRow back onBack={() => (router.canGoBack() ? router.back() : router.replace('/bookings'))} />
      {q.loading ? (
        <CardSkeleton />
      ) : q.error || !l ? (
        <ErrorState message={q.error ?? t('somethingWrong')} onRetry={q.refetch} />
      ) : (
        <>
          <PageTitle eyebrow={l.code} title={`${l.pickup.city} → ${l.drop.city}`} right={<StatusPill label={loadStatusText(t, l.status)} tint={loadTint[l.status]} />} />
          {posted && l.status === 'OPEN' ? <Banner icon="check-circle" tint="green" title={t('posted', { city: l.pickup.city })} /> : null}
          {error ? <Banner icon="alert-circle" tint="red" failed title={error} /> : null}

          <Card tone="dark" style={styles.priceCard}>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="eyebrow" color="textInverseMuted">{agreed != null ? t('agreedPrice') : t('price')}</AppText>
              <AppText variant="small" color="textInverseMuted">{`${tonnes(t, l.weightTonnes)} · ${truckLabel(t, l.truckType)}`}</AppText>
              {agreed != null && agreed !== l.offer ? <AppText variant="small" color="textInverseMuted">{t('youPosted', { amount: formatINR(l.offer) })}</AppText> : null}
            </View>
            <AppText variant="h1" color="textInverse">{formatINR(agreed ?? l.offer)}</AppText>
          </Card>

          {l.booking ? (
            <>
              <SectionHeader title={t('tabBookings')} />
              <TripCard booking={l.booking} role="SUPPLIER" onChanged={() => void q.refetch()} />
            </>
          ) : null}

          {l.status === 'OPEN' ? (
            <>
              <SectionHeader title={`${t('offers')} (${pending.length})`} />
              {pending.length === 0 ? (
                <EmptyState icon="message-circle" title={t('noOffersYet')} message={t('driversSawLoad')} actionLabel={t('findTruckYourself')} onAction={() => router.push(`/market/choose-truck/${l.id}`)} />
              ) : (
                <>
                  {pending.map((x) => (
                    <QuoteRow
                      key={x.id}
                      quote={x}
                      badges={badgesFor(x.id)}
                      right={
                        <View style={{ gap: space.sm }}>
                          <Button title={t('acceptBook')} iconLeft="check" size="md" loading={busy === `a${x.id}`} disabled={!!busy} onPress={() => run(`a${x.id}`, () => api.loads.acceptQuote(l.id, x.id))} />
                          <Button title={t('decline')} variant="ghost" size="sm" loading={busy === `d${x.id}`} disabled={!!busy} onPress={() => run(`d${x.id}`, () => api.loads.declineQuote(l.id, x.id))} />
                        </View>
                      }
                    />
                  ))}
                  <Button title={t('findTruckYourself')} variant="outline" size="md" iconLeft="truck" onPress={() => router.push(`/market/choose-truck/${l.id}`)} />
                </>
              )}
            </>
          ) : null}

          {l.invites.length > 0 ? (
            <>
              <SectionHeader title={t('askedTrucks')} />
              <Card style={{ gap: space.md }}>
                {l.invites.map((iv) => (
                  <View key={iv.id} style={styles.row}>
                    <View style={{ flex: 1 }}>
                      <AppText variant="bodyStrong">{`${iv.vehicle.registrationNumber} · ${iv.driver.name}`}</AppText>
                      <AppText variant="small" color="textMuted">{`${truckLabel(t, iv.vehicle.truckType)} · ${tonnes(t, iv.vehicle.capacityTonnes)}`}</AppText>
                    </View>
                    <StatusPill label={inviteText(t, iv.status)} tint={iv.status === 'ACCEPTED' ? 'green' : iv.status === 'PENDING' ? 'amber' : 'navy'} />
                  </View>
                ))}
              </Card>
            </>
          ) : null}

          <SectionHeader title={t('details')} />
          {l.photos.length > 0 || l.status === 'OPEN' ? (
            <>
              <AppText variant="smallStrong">{t('photos')}</AppText>
              <PhotoStrip
                photos={l.photos}
                onRemove={l.status === 'OPEN' ? (pid) => run('photo', () => api.loads.removePhoto(l.id, pid)) : undefined}
                onAdd={l.status === 'OPEN' && l.photos.length < 6 ? addPhotos : undefined}
              />
            </>
          ) : null}
          <LoadDetails load={l} />

          {closed.length > 0 ? (
            <>
              <SectionHeader title={t('earlierOffers')} />
              {closed.map((x) => (
                <QuoteRow key={x.id} quote={x} right={<AppText variant="small" color="textMuted">{closedText(x.status)}</AppText>} />
              ))}
            </>
          ) : null}

          {l.status === 'OPEN' ? <ConfirmButton title={t('cancelLoad')} iconLeft="x-circle" variant="ghost" size="md" loading={busy === 'cancel'} onConfirm={() => run('cancel', () => api.loads.cancel(l.id))} /> : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  priceCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
});
