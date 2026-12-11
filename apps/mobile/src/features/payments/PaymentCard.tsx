import { formatINR, type BookingPaymentState } from '@goodskart/shared-types';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { AppText, Button, Card, StatusPill } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { errorMessage, useApi } from '@/lib/use-api';
import { space, type Tint } from '@/theme';

const tint: Record<BookingPaymentState['state'], Tint> = { NOT_CONFIGURED: 'navy', UNPAID: 'amber', PENDING: 'blue', PAID: 'green', REFUNDED: 'violet', PARTIALLY_REFUNDED: 'violet', NOT_PAYABLE: 'navy' };

/**
 * Supplier: pay for a booking with Razorpay. The server creates the order; Razorpay Checkout opens in the
 * same tab on the website, or the in-app browser in the phone app; the payment counts only after the server verifies Razorpay's signature.
 */
export function PaymentCard({ bookingId }: { bookingId: string }) {
  const t = useT();
  const q = useApi(() => api.bookings.payment(bookingId), [bookingId]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const p = q.data;
  if (!p) return null;

  const pay = async () => {
    setBusy(true);
    setError(undefined);
    try {
      if (Platform.OS === 'web') {
        // Website: open checkout in this same tab (pop-ups get blocked after an await) and come back to
        // /payment-done on this site, which re-reads the payment from the server.
        const c = await api.bookings.startCheckout(bookingId, `${window.location.origin}/payment-done`);
        window.location.assign(c.checkoutUrl);
        return;
      }
      const returnUrl = Linking.createURL('payment-done');
      const c = await api.bookings.startCheckout(bookingId, returnUrl);
      await WebBrowser.openAuthSessionAsync(c.checkoutUrl, returnUrl);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      void q.refetch();
    }
  };

  return (
    <Card style={{ gap: space.sm }}>
      <View style={styles.row}>
        <AppText variant="bodyStrong" style={{ flex: 1 }}>{t('payment')}</AppText>
        <StatusPill label={t(`pay_${p.state}`)} tint={tint[p.state]} />
      </View>
      <AppText variant="h2">{formatINR(p.amount)}</AppText>
      {p.state === 'PARTIALLY_REFUNDED' || p.state === 'REFUNDED' ? <AppText variant="small" color="textMuted">{t('refundedAmount', { amount: formatINR(p.latest?.refunded ?? 0) })}</AppText> : null}
      {p.state === 'NOT_CONFIGURED' ? <AppText variant="small" color="textMuted">{t('payNotSetUp')}</AppText> : null}
      {p.state === 'NOT_CONFIGURED' && __DEV__ ? <AppText variant="caption" color="warning">{t('payKeysDev')}</AppText> : null}
      {p.latest?.status === 'FAILED' && p.canPay ? <AppText variant="small" color="danger">{p.latest.errorDescription ?? t('payFailed')}</AppText> : null}
      {p.canPay ? <Button title={t('payNow', { amount: formatINR(p.amount) })} iconLeft="credit-card" size="md" loading={busy} onPress={pay} /> : null}
      {p.config.mode === 'test' && (p.canPay || p.latest) ? <AppText variant="caption" color="textSubtle">{t('testModeNote')}</AppText> : null}
      {p.canPay ? <AppText variant="caption" color="textSubtle">{t('payWhere')}</AppText> : null}
      {error ? <AppText variant="small" color="danger">{error}</AppText> : null}
    </Card>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: space.sm } });
