import { formatINR, truckTypeMatches, type LoadForDriver } from '@goodskart/shared-types';
import { fieldErrors, quoteSchema } from '@goodskart/validation';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { PhotoStrip } from '@/components/domain';
import { AppText, Banner, Button, Card, CardSkeleton, ChoiceRow, ErrorState, HeroCard, HeroChip, Screen, SectionHeader, StatusPill, TextField, TopRow } from '@/components/ui';
import { useI18n } from '@/i18n';
import { shortDate, truckLabel } from '@/i18n/labels';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errorMessage, useApi } from '@/lib/use-api';
import { colors, space } from '@/theme';
import { LoadDetails } from './LoadDetails';
import { callPhone, ConfirmButton } from './TripCard';

/** Driver: one load. One big Accept button; Offer my price, Call supplier, Save and Not interested are secondary. */
export function DriverLoadScreen() {
  const { t, lang } = useI18n();
  const { id, offer } = useLocalSearchParams<{ id: string; offer?: string }>();
  const { user } = useAuth();
  const q = useApi(() => api.market.detail(id), [id]);
  const vehicles = useApi(() => api.me.vehicles());
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [quoting, setQuoting] = useState(false);
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [quoteErr, setQuoteErr] = useState<Record<string, string>>({});
  const [vehicleId, setVehicleId] = useState<string>();

  const l = q.data;
  const fits = (vehicles.data ?? []).filter((v) => v.status === 'APPROVED' && l && v.capacityTonnes >= l.minCapacityTonnes && truckTypeMatches(l.truckType, v.truckType));
  const chosen = vehicleId ?? l?.invite?.vehicle.id ?? fits.find((v) => v.isPrimary)?.id ?? fits[0]?.id;
  const verified = user?.kycStatus === 'VERIFIED';

  const run = async (key: string, fn: () => Promise<LoadForDriver | unknown>, done?: string) => {
    setBusy(key);
    setError(undefined);
    setNotice(undefined);
    try {
      const r = await fn();
      if (r && typeof r === 'object' && 'saved' in r && 'code' in r) q.setData(r as LoadForDriver);
      else await q.refetch();
      if (done) setNotice(done);
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(undefined);
    }
  };

  const submitQuote = async () => {
    const parsed = quoteSchema.safeParse({ amountRupees: amount, vehicleId: chosen, message });
    if (!parsed.success) return setQuoteErr(fieldErrors(parsed.error));
    if (await run('quote', () => api.market.quote(id, { amountRupees: parsed.data.amountRupees, vehicleId: chosen, message: parsed.data.message }), t('offerSent'))) setQuoting(false);
  };

  const callSupplier = async () => {
    setBusy('contact');
    setError(undefined);
    try {
      const c = await api.market.contact(id);
      if (c.phone) callPhone(c.phone);
      setNotice(`${c.name} · ${c.businessName}${c.phone ? ` · ${c.phone}` : ''}`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  };

  const mine = l?.myQuote;
  const bookedByMe = l?.status === 'BOOKED' && mine?.status === 'ACCEPTED';
  const quoteLabel = mine ? { PENDING: t('offerWaiting'), ACCEPTED: t('offerAccepted'), DECLINED: t('offerDeclined'), WITHDRAWN: t('offerWithdrawn') }[mine.status] : '';
  const canAct = l?.status === 'OPEN' && verified && fits.length > 0;
  // "Send offer" on a list card opens this page with the price form already open.
  const autoOpened = useRef(false);
  useEffect(() => {
    if (offer === '1' && canAct && l && !autoOpened.current) {
      autoOpened.current = true;
      setQuoting(true);
      setAmount(String((l.myQuote?.amount ?? l.offer) / 100));
    }
  }, [offer, canAct, l]);

  return (
    <Screen
      refreshing={q.refreshing}
      onRefresh={q.refetch}
      footer={
        l && l.status === 'OPEN' && !quoting ? (
          <View style={{ gap: space.sm }}>
            <Button
              title={t('acceptFor', { amount: formatINR(l.offer) })}
              iconLeft="check"
              loading={busy === 'accept'}
              disabled={!!busy || !canAct}
              onPress={() => run('accept', () => api.market.accept(id, chosen), l.invite?.status === 'PENDING' ? t('bookedYou') : t('acceptedWait'))}
            />
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <View style={{ flex: 1 }}>
                <Button title={mine?.status === 'PENDING' ? t('changeMyPrice') : t('offerMyPrice')} variant="outline" size="md" disabled={!canAct} onPress={() => { setQuoting(true); setAmount(String((mine?.amount ?? l.offer) / 100)); }} />
              </View>
              <View style={{ flex: 1 }}>
                <Button title={t('callSupplier')} variant="outline" size="md" iconLeft="phone" loading={busy === 'contact'} disabled={!verified} onPress={callSupplier} />
              </View>
            </View>
          </View>
        ) : undefined
      }>
      <TopRow back right={l ? <Button title={l.saved ? t('saved') : t('saveLoad')} iconLeft="bookmark" size="sm" variant={l.saved ? 'ghost' : 'secondary'} fullWidth={false} loading={busy === 'save'} onPress={() => run('save', async () => { await (l.saved ? api.market.unsave(id) : api.market.save(id)); })} /> : undefined} />
      {q.loading ? (
        <CardSkeleton />
      ) : q.error || !l ? (
        <ErrorState message={q.error ?? t('loadClosed')} onRetry={q.refetch} />
      ) : (
        <>
          <HeroCard>
            <AppText variant="h2" color="textInverse">{`${l.pickup.city} → ${l.drop.city}`}</AppText>
            <View>
              <AppText variant="eyebrow" color="textInverseMuted">{bookedByMe ? t('agreedPrice') : t('price')}</AppText>
              <AppText variant="display" color="textInverse">{formatINR(bookedByMe && mine ? mine.amount : l.offer)}</AppText>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              <HeroChip icon="navigation" label={t('km', { n: l.distanceKm })} />
              {l.distanceFromYouKm != null ? <HeroChip icon="map-pin" label={t('fromYou', { n: l.distanceFromYouKm })} /> : null}
              <HeroChip icon="calendar" label={shortDate(lang, l.pickupDate)} />
            </View>
          </HeroCard>
          {l.invite?.status === 'PENDING' ? <Banner icon="star" tint="blue" title={t('askedForYourTruck', { name: l.supplier.businessName })} /> : null}
          {bookedByMe ? (
            <Card style={{ gap: space.sm, backgroundColor: colors.successSoft, borderColor: '#BFE8CF' }}>
              <AppText variant="h3" color="success">{t('youGotIt')}</AppText>
              <Button title={t('tabMyTrips')} size="md" onPress={() => router.push('/trips')} />
            </Card>
          ) : null}
          {l.status !== 'OPEN' && !bookedByMe ? <Banner icon="info" tint="amber" title={t('loadClosed')} /> : null}
          {!verified && l.status === 'OPEN' ? <Banner icon="shield" tint="amber" title={t(user?.hasProof === false ? 'kycPendingDriver' : 'kycNeeded')} /> : null}
          {l.status === 'OPEN' && verified && !vehicles.loading && fits.length === 0 ? <Banner icon="alert-triangle" tint="amber" title={t('noFittingTruck')} /> : null}
          {notice ? <Banner icon="check-circle" tint="green" title={notice} /> : null}
          {error ? <Banner icon="alert-circle" tint="red" title={error} /> : null}

          {mine && mine.status !== 'WITHDRAWN' ? (
            <Card style={{ gap: space.xs }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <AppText variant="small" color="textMuted">{t('yourOffer')}</AppText>
                <StatusPill label={quoteLabel} tint={mine.status === 'ACCEPTED' ? 'green' : mine.status === 'PENDING' ? 'amber' : 'red'} />
              </View>
              <AppText variant="h2">{formatINR(mine.amount)}</AppText>
              {mine.status === 'PENDING' ? <Button title={t('withdrawOffer')} size="sm" variant="ghost" loading={busy === 'withdraw'} onPress={() => run('withdraw', () => api.market.withdrawQuote(id))} /> : null}
            </Card>
          ) : null}

          {l.status === 'OPEN' && fits.length > 1 ? (
            <View style={{ gap: space.sm }}>
              <AppText variant="bodyStrong">{t('chooseTruck')}</AppText>
              {fits.map((v) => <ChoiceRow key={v.id} icon="truck" title={v.registrationNumber} subtitle={truckLabel(t, v.truckType)} selected={chosen === v.id} onPress={() => setVehicleId(v.id)} />)}
            </View>
          ) : null}

          {quoting ? (
            <Card style={{ gap: space.md }}>
              <TextField label={t('yourPrice')} prefix="₹" keyboardType="number-pad" value={amount} onChangeText={(v) => { setAmount(v.replace(/[^0-9]/g, '')); setQuoteErr({}); }} error={quoteErr.amountRupees} />
              <TextField label={t('messageOptional')} optional value={message} onChangeText={setMessage} error={quoteErr.message} />
              <Button title={t('sendOffer')} loading={busy === 'quote'} onPress={submitQuote} />
              <Button title={t('cancel')} variant="ghost" size="md" onPress={() => setQuoting(false)} />
            </Card>
          ) : null}

          <LoadDetails load={l} />
          {l.photos.length ? <PhotoStrip photos={l.photos} /> : null}

          <SectionHeader title={t('supplier')} />
          <Card style={{ gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <AppText variant="bodyStrong" style={{ flex: 1 }}>{l.supplier.businessName}</AppText>
              {l.supplier.verified ? <StatusPill label={`✓ ${t('verifiedBadge')}`} tint="green" /> : null}
            </View>
            <AppText variant="small" color="textMuted">{`${l.supplier.city}, ${l.supplier.state}`}</AppText>
          </Card>

          {l.status === 'OPEN' && mine?.status !== 'ACCEPTED' ? (
            <ConfirmButton title={t('notInterested')} iconLeft="thumbs-down" variant="ghost" loading={busy === 'reject'} onConfirm={async () => { if (await run('reject', () => api.market.reject(id))) (router.canGoBack() ? router.back() : router.replace('/loads')); }} />
          ) : null}
        </>
      )}
    </Screen>
  );
}
