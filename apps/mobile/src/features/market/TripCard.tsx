import { formatINR, isFareDue, type Booking, type TripStage } from '@goodskart/shared-types';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { AppText, Avatar, Banner, Button, StatusPill } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/use-api';
import { colors, radius, space } from '@/theme';
import { BookingSummary } from './SimpleCards';
import { stageTint } from '../trip/tripUi';

/** Press once to arm, again to confirm. (Alert dialogs do nothing on web, so confirmations stay inline.) */
export function ConfirmButton({ title, onConfirm, loading, variant = 'danger', iconLeft, size = 'sm' }: { title: string; onConfirm: () => void; loading?: boolean; variant?: 'danger' | 'secondary' | 'ghost' | 'success'; iconLeft?: 'x' | 'trash-2' | 'x-circle' | 'thumbs-down' | 'check-circle'; size?: 'sm' | 'md' | 'lg' }) {
  const t = useT();
  const [armed, setArmed] = useState(false);
  return (
    <Button
      title={armed ? t('tapAgain') : title}
      size={size}
      variant={armed ? (variant === 'success' ? 'dark' : 'danger') : variant}
      iconLeft={iconLeft}
      loading={loading}
      onPress={() => {
        if (!armed) {
          setArmed(true);
          setTimeout(() => setArmed(false), 4000);
          return;
        }
        setArmed(false);
        onConfirm();
      }}
    />
  );
}

export const callPhone = (phone: string | null | undefined) => {
  if (phone) void Linking.openURL(`tel:${phone}`);
};

/**
 * A booking with only the next action. Driver: Call + one big "Open trip" (the trip screen has the steps and the map).
 * Supplier: Call + Track, and the payment state.
 */
const STAGES: TripStage[] = ['NOT_STARTED', 'TO_PICKUP', 'LOADED', 'TO_DROP', 'COMPLETED'];
/** How far along the trip is, 0 to 1, from its stage. */
const stageProgress = (s: TripStage) => Math.max(0, STAGES.indexOf(s)) / (STAGES.length - 1);

export function TripCard({ booking, role, onChanged }: { booking: Booking; role: 'DRIVER' | 'SUPPLIER'; onChanged: (b: Booking) => void }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const b = booking;
  const live = b.status === 'ACCEPTED' || b.status === 'IN_TRANSIT';
  const due = isFareDue(b);
  const started = b.tripStage !== 'NOT_STARTED';

  const cancel = async () => {
    setBusy(true);
    setError(undefined);
    try {
      onChanged(await api.bookings.setStatus(b.id, 'CANCELLED'));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const otherPhone = role === 'DRIVER' ? b.supplierPhone : b.driverPhone;
  const otherName = role === 'DRIVER' ? b.supplierName : b.driverName;
  const open = () => router.push(role === 'DRIVER' ? `/market/trip/${b.id}` : `/market/track/${b.id}`);

  return (
    <View style={{ gap: space.sm }}>
      <BookingSummary booking={b} onPress={live || due ? open : undefined}>
        {live ? (
          <>
            {otherName ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: '#EDF1F6' }}>
                <Avatar name={otherName} size={34} tone="blue" />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <AppText variant="caption" color="textMuted">{role === 'DRIVER' ? t('supplier') : t('driver')}</AppText>
                  <AppText variant="smallStrong" numberOfLines={1}>{`${otherName}${b.vehicleNumber ? ` · ${b.vehicleNumber}` : ''}`}</AppText>
                </View>
              </View>
            ) : null}
            {started ? (
              <View style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm }}>
                  <StatusPill label={t(`stage_${b.tripStage}`)} tint={stageTint[b.tripStage]} />
                  <AppText variant="caption" color="textMuted">{`${Math.round(stageProgress(b.tripStage) * 100)}%`}</AppText>
                </View>
                <View style={{ height: 6, borderRadius: radius.pill, backgroundColor: colors.canvas, overflow: 'hidden' }}>
                  <View style={{ height: 6, width: `${Math.round(stageProgress(b.tripStage) * 100)}%`, borderRadius: radius.pill, backgroundColor: colors.success }} />
                </View>
              </View>
            ) : null}
            {role === 'SUPPLIER' && b.paymentStatus ? <AppText variant="small" color="textMuted">{`${t('payment')}: ${t(`ps_${b.paymentStatus}`)}`}</AppText> : null}
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              {otherPhone ? <View style={{ flex: 1 }}><Button title={t('call')} variant="outline" size="md" iconLeft="phone" onPress={() => callPhone(otherPhone)} /></View> : null}
              {role === 'SUPPLIER' ? <View style={{ flex: 1 }}><Button title={t('track')} size="md" iconLeft="navigation" onPress={open} /></View> : null}
              {role === 'DRIVER' ? <View style={{ flex: 1.3 }}><Button title={started ? t('openTrip') : t('startTripBtn')} size="md" iconLeft={started ? 'navigation' : 'play'} onPress={open} /></View> : null}
            </View>
          </>
        ) : null}
        {due ? <Button title={t(role === 'DRIVER' ? 'collectFare' : 'payDriver')} size="md" iconLeft="credit-card" onPress={open} /> : null}
        {b.status === 'DELIVERED' && !due ? <AppText variant="small" color="success">{t(b.fareReceived === 'CASH' ? 'farePaidCash' : b.fareReceived === 'UPI' ? 'farePaidUpi' : 'farePaidOnline', { amount: formatINR(b.fare) })}</AppText> : null}
      </BookingSummary>
      {b.status === 'ACCEPTED' && !started && role === 'SUPPLIER' ? <ConfirmButton title={t('cancel')} variant="ghost" iconLeft="x" loading={busy} onConfirm={cancel} /> : null}
      {error ? <Banner icon="alert-circle" tint="red" failed title={error} /> : null}
    </View>
  );
}
