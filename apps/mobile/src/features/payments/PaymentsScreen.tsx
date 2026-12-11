import { formatINR, type PaymentRecord, type PaymentStatus } from '@goodskart/shared-types';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { AppText, Card, CardSkeleton, EmptyState, ErrorState, PageTitle, Screen, StatusPill, TopRow } from '@/components/ui';
import { useI18n } from '@/i18n';
import { shortDate } from '@/i18n/labels';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { space, type Tint } from '@/theme';

export const paymentTint: Record<PaymentStatus, Tint> = { CREATED: 'navy', AUTHORIZED: 'blue', CAPTURED: 'green', PARTIALLY_REFUNDED: 'violet', REFUNDED: 'violet', FAILED: 'red' };

/** Supplier: every online payment attempt with its status and refunds. Straight from the server's records. */
export function PaymentsScreen() {
  const { t } = useI18n();
  const q = useApi(() => api.payments.mine(), []);
  return (
    <Screen refreshing={q.refreshing} onRefresh={q.refetch}>
      <TopRow back onBack={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} />
      <PageTitle title={t('myPayments')} subtitle={t('myPaymentsSub')} />
      {q.loading ? (
        <CardSkeleton />
      ) : q.error ? (
        <ErrorState message={q.error} onRetry={q.refetch} />
      ) : !q.data?.length ? (
        <EmptyState icon="credit-card" title={t('noPayments')} message={t('noPaymentsSub')} />
      ) : (
        q.data.map((p) => <PaymentRow key={p.id} p={p} />)
      )}
    </Screen>
  );
}

function PaymentRow({ p }: { p: PaymentRecord }) {
  const { t, lang } = useI18n();
  return (
    <Card onPress={() => router.push(`/market/track/${p.bookingId}`)} style={{ gap: space.xs }}>
      <View style={styles.row}>
        <AppText variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{p.route}</AppText>
        <AppText variant="h3">{formatINR(p.amount)}</AppText>
      </View>
      <View style={styles.row}>
        <AppText variant="small" color="textMuted" style={{ flex: 1 }}>{`${p.bookingCode} · ${shortDate(lang, p.createdAt)}${p.method ? ` · ${p.method.toUpperCase()}` : ''}${p.mode === 'test' ? ' · TEST' : ''}`}</AppText>
        <StatusPill label={t(`ps_${p.status}`)} tint={paymentTint[p.status]} />
      </View>
      {p.status === 'FAILED' && p.errorDescription ? <AppText variant="caption" color="danger">{p.errorDescription}</AppText> : null}
      {p.refunds.map((r) => (
        <AppText key={r.id} variant="caption" color="textMuted">{t('refundLine', { amount: formatINR(r.amount), status: t(`rs_${r.status}`), date: shortDate(lang, r.createdAt) })}</AppText>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: space.sm } });
