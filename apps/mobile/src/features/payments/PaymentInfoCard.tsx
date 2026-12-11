import { StyleSheet, View } from 'react-native';
import { AppText, Card, Icon, StatusPill } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { colors, space } from '@/theme';

/**
 * Booking flow: shows how payment works before the supplier confirms, and whether online payment (Razorpay) is on.
 * In development, when the Razorpay keys are missing, it says exactly what to add.
 */
export function PaymentInfoCard() {
  const t = useT();
  const cfg = useApi(() => api.payments.config());
  const c = cfg.data;
  if (!c) return null;
  return (
    <Card style={{ gap: space.sm }}>
      <View style={styles.row}>
        <Icon name="credit-card" color={c.enabled ? 'primary' : 'textMuted'} />
        <AppText variant="bodyStrong" style={{ flex: 1 }}>{t('howYouPay')}</AppText>
        <StatusPill label={c.enabled ? (c.mode === 'test' ? t('razorpayTest') : t('razorpayOn')) : t('payOff')} tint={c.enabled ? (c.mode === 'test' ? 'amber' : 'green') : 'navy'} />
      </View>
      <View style={styles.steps}>
        {[t('payStep1'), t('payStep2'), t('payStep3')].map((s, i) => (
          <View key={i} style={styles.row}>
            <View style={styles.num}><AppText variant="caption" color="textInverse">{String(i + 1)}</AppText></View>
            <AppText variant="small" style={{ flex: 1 }}>{s}</AppText>
          </View>
        ))}
      </View>
      {c.enabled ? (
        <AppText variant="caption" color="textSubtle">{c.mode === 'test' ? t('testModeNote') : t('payMethods')}</AppText>
      ) : (
        <>
          <AppText variant="small" color="textMuted">{t('payNotSetUp')}</AppText>
          {__DEV__ ? <AppText variant="caption" color="warning">{t('payKeysDev')}</AppText> : null}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  steps: { gap: 6 },
  num: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});
