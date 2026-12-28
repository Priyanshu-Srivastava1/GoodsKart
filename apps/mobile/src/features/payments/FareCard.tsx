import { formatINR, type FareMethod, type FarePayment } from '@goodskart/shared-types';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { AppText, Banner, Button, Card, ChoiceRow, Segmented, StatusPill } from '@/components/ui';
import { useT, type T } from '@/i18n';
import { api } from '@/lib/api';
import { errorMessage, useApi } from '@/lib/use-api';
import { space, type Tint } from '@/theme';
import { ConfirmButton } from '../market/TripCard';
import { PaymentCard } from './PaymentCard';
import { UpiQr } from './UpiQr';

/** UPI apps refuse a QR photo from the gallery above this, and most banks stop a day's UPI at one lakh. */
const QR_PHOTO_LIMIT = 2_000_00;
const UPI_DAY_LIMIT = 1_00_000_00;

const isOpen = (f: FarePayment) => f.state === 'DUE' || f.state === 'CUSTOMER_PAID';

/**
 * The fare, re-read every few seconds while it is open, so one side's tap shows up on the other's phone.
 * `stage` re-reads it at once when the trip moves on (the QR opens when the delivery starts).
 */
function useFare(bookingId: string, stage: string) {
  const q = useApi(() => api.bookings.fare(bookingId), [bookingId]);
  const { setData } = q;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  /** Counts taps, so a slower background read never puts back what a tap just changed. */
  const taps = useRef(0);
  const state = q.data?.state;
  const open = !!q.data && isOpen(q.data);
  const settled = state === 'RECEIVED' || state === 'PAID_ONLINE' || state === 'NOT_PAYABLE';

  useEffect(() => {
    if (settled) return;
    const read = async () => {
      const before = taps.current;
      try {
        const f = await api.bookings.fare(bookingId);
        if (taps.current === before) setData(f);
      } catch {
        /* no network: the next read tries again */
      }
    };
    void read();
    const iv = setInterval(read, open ? 5_000 : 20_000);
    return () => clearInterval(iv);
  }, [bookingId, stage, open, settled, setData]);

  const run = async (fn: () => Promise<FarePayment>) => {
    taps.current += 1;
    setBusy(true);
    setError(undefined);
    try {
      setData(await fn());
    } catch (e) {
      setError(errorMessage(e));
      void q.refetch();
    } finally {
      taps.current += 1;
      setBusy(false);
    }
  };
  return { fare: q.data, busy, error: error ?? (q.data ? undefined : (q.error ?? undefined)), run };
}

function Head({ title, fare, driver }: { title: string; fare: FarePayment; driver?: boolean }) {
  const t = useT();
  const pill: [string, Tint] = fare.state === 'CUSTOMER_PAID' ? [t(driver ? 'fareCheckPillDriver' : 'fareCheckPill'), 'blue'] : [t('fareDuePill'), 'amber'];
  return (
    <View style={{ gap: 2 }}>
      <View style={styles.row}>
        <AppText variant="bodyStrong" style={{ flex: 1 }}>{title}</AppText>
        <StatusPill label={pill[0]} tint={pill[1]} />
      </View>
      <AppText variant="h1">{formatINR(fare.amount)}</AppText>
    </View>
  );
}

function PaidBanner({ fare }: { fare: FarePayment }) {
  const t = useT();
  const amount = formatINR(fare.amount);
  if (fare.state === 'PAID_ONLINE') return <Banner icon="check-circle" tint="green" title={t('farePaidOnline', { amount })} />;
  return <Banner icon="check-circle" tint="green" title={t(fare.method === 'CASH' ? 'farePaidCash' : 'farePaidUpi', { amount })} message={t('driverConfirmed')} />;
}

const methodName = (t: T, m: FareMethod) => t(m === 'UPI' ? 'fareUpi' : 'fareCash');

/** Customer: choose UPI or cash, then the driver's QR with the fare in it. Paid only once the driver confirms. */
export function PayDriverCard({ bookingId, stage }: { bookingId: string; stage: string }) {
  const t = useT();
  const { fare, busy, error, run } = useFare(bookingId, stage);
  if (!fare) return error ? <Banner icon="alert-circle" tint="red" title={error} /> : null;
  if (fare.state === 'NOT_PAYABLE') return null;
  if (fare.state === 'RECEIVED') return <PaidBanner fare={fare} />;
  // Paid through the gateway: its own card has the status and refunds.
  if (fare.state === 'PAID_ONLINE') return <PaymentCard bookingId={bookingId} />;

  const amount = formatINR(fare.amount);
  const open = isOpen(fare);
  const choose = (m: FareMethod) => run(() => api.bookings.chooseFareMethod(bookingId, m));
  return (
    <>
      <Card style={{ gap: space.md }}>
        <Head title={t('payDriver')} fare={fare} />
        <AppText variant="small" color="textMuted">{t('payDriverHow')}</AppText>
        {fare.driverHasUpi ? (
          <ChoiceRow title={t('fareUpi')} selected={fare.method === 'UPI'} onPress={() => void choose('UPI')} />
        ) : (
          <AppText variant="small" color="textMuted">{t('driverNoUpi')}</AppText>
        )}
        <ChoiceRow title={t('fareCash')} selected={fare.method === 'CASH'} onPress={() => void choose('CASH')} />

        {fare.method === 'CASH' ? <AppText variant="small">{t(open ? 'payCashNow' : 'payCashLater', { amount })}</AppText> : null}
        {fare.method === 'UPI' && !open && fare.driverHasUpi ? <AppText variant="small">{t('payDriverLater')}</AppText> : null}
        {fare.method === 'UPI' && fare.upi ? (
          <>
            <UpiQr text={fare.upi.link} label={t('scanDriverQr')} />
            <AppText variant="bodyStrong" align="center">{t('scanDriverQr')}</AppText>
            <View>
              {fare.upi.name ? <AppText variant="small" color="textMuted" align="center">{fare.upi.name}</AppText> : null}
              <AppText variant="bodyStrong" align="center" selectable>{fare.upi.id}</AppText>
            </View>
            <CopyButton text={fare.upi.id} />
            <AppText variant="small" color="textMuted">{t('scanFromPhone', { amount })}</AppText>
            <AppText variant="small" color="textMuted">{t('checkPayName')}</AppText>
            {fare.amount > QR_PHOTO_LIMIT ? <AppText variant="small" color="textMuted">{t('noQrPhoto')}</AppText> : null}
            {fare.amount > UPI_DAY_LIMIT ? <AppText variant="small" color="warning">{t('upiDayLimit')}</AppText> : null}
            {fare.state === 'CUSTOMER_PAID' ? (
              <Banner icon="clock" tint="blue" title={t('waitDriverConfirm')} message={t('waitDriverConfirmSub')} />
            ) : (
              <ConfirmButton title={t('iHavePaid', { amount })} size="md" variant="success" iconLeft="check-circle" loading={busy} onConfirm={() => void run(() => api.bookings.sayFarePaid(bookingId))} />
            )}
          </>
        ) : null}
        {error ? <AppText variant="small" color="danger">{error}</AppText> : null}
      </Card>
      {/* The online gateway, once its keys are set on the server. */}
      <PaymentCard bookingId={bookingId} />
    </>
  );
}

/** Driver: show my QR with the fare in it (or take cash), then confirm the money arrived. */
export function CollectFareCard({ bookingId, stage }: { bookingId: string; stage: string }) {
  const t = useT();
  const { fare, busy, error, run } = useFare(bookingId, stage);
  const [picked, setPicked] = useState<FareMethod>();
  const chosen = fare?.method;
  // The customer changed their mind: follow them.
  useEffect(() => setPicked(undefined), [chosen]);
  if (!fare) return error ? <Banner icon="alert-circle" tint="red" title={error} /> : null;
  if (fare.state === 'NOT_PAYABLE') return null;
  if (fare.state === 'RECEIVED' || fare.state === 'PAID_ONLINE') return <PaidBanner fare={fare} />;

  const amount = formatINR(fare.amount);
  const addUpi = <Button title={t('addUpi')} variant="outline" size="md" iconLeft="plus" onPress={() => router.push('/account/upi')} />;
  if (!isOpen(fare)) {
    return (
      <Card style={{ gap: space.sm }}>
        <Head title={t('collectFare')} fare={fare} driver />
        {chosen ? <AppText variant="small">{t('customerPicked', { how: methodName(t, chosen) })}</AppText> : null}
        <AppText variant="small" color="textMuted">{t(fare.driverHasUpi ? 'collectLater' : 'addUpiFirst')}</AppText>
        {fare.driverHasUpi ? null : addUpi}
      </Card>
    );
  }
  const show: FareMethod = picked ?? chosen ?? (fare.driverHasUpi ? 'UPI' : 'CASH');
  return (
    <Card tone="highlight" style={{ gap: space.md }}>
      <Head title={t('collectFare')} fare={fare} driver />
      {chosen ? <AppText variant="small">{t('customerPicked', { how: methodName(t, chosen) })}</AppText> : null}
      {fare.state === 'CUSTOMER_PAID' ? <Banner icon="alert-circle" tint="blue" title={t('customerSaysPaid')} message={t('customerSaysPaidSub')} /> : null}
      <Segmented<FareMethod> value={show} onChange={setPicked} options={[{ value: 'UPI', label: t('fareUpi') }, { value: 'CASH', label: t('fareCash') }]} />
      {show === 'CASH' ? (
        <AppText variant="body">{t('takeCash', { amount })}</AppText>
      ) : fare.upi ? (
        <>
          <AppText variant="bodyStrong" align="center">{t('showQrToCustomer')}</AppText>
          <UpiQr text={fare.upi.link} label={t('testMyQr')} size={240} />
          <AppText variant="small" color="textMuted" align="center">{fare.upi.id}</AppText>
          {fare.amount > UPI_DAY_LIMIT ? <AppText variant="small" color="warning">{t('upiDayLimit')}</AppText> : null}
        </>
      ) : (
        <>
          <AppText variant="body">{t('addUpiFirst')}</AppText>
          {addUpi}
        </>
      )}
      {show === 'CASH' || fare.upi ? (
        <ConfirmButton
          key={show}
          title={t(show === 'CASH' ? 'receivedCash' : 'receivedUpi', { amount })}
          size="lg"
          variant="success"
          iconLeft="check-circle"
          loading={busy}
          onConfirm={() => void run(() => api.bookings.confirmFare(bookingId, show))}
        />
      ) : null}
      {error ? <AppText variant="small" color="danger">{error}</AppText> : null}
    </Card>
  );
}

/** Website only: the phone app has no clipboard module, and the UPI ID above can be selected there. */
function CopyButton({ text }: { text: string }) {
  const t = useT();
  const [done, setDone] = useState(false);
  if (Platform.OS !== 'web') return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 3000);
    } catch {
      /* the browser refused: the ID above can be selected by hand */
    }
  };
  return <Button title={t(done ? 'copied' : 'copyUpi')} variant="outline" size="md" iconLeft={done ? 'check' : 'copy'} onPress={() => void copy()} />;
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: space.sm } });
