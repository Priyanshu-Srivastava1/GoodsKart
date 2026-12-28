import { upiPayLink } from '@goodskart/shared-types';
import { driverUpiSchema } from '@goodskart/validation';
import { useEffect, useState } from 'react';
import { AppText, BackButton, Banner, Button, Card, CardSkeleton, ErrorState, Screen, TextField } from '@/components/ui';
import { UpiQr } from '@/features/payments/UpiQr';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errorMessage, useApi } from '@/lib/use-api';
import { space } from '@/theme';

/** Driver > Profile > My UPI ID: where customers pay the fare. */
export function UpiScreen() {
  const t = useT();
  const { user } = useAuth();
  const q = useApi(() => api.me.driverUpi());
  const [value, setValue] = useState('');
  const [error, setError] = useState<string>();
  const [serverError, setServerError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const savedId = q.data?.upiId ?? '';
  useEffect(() => setValue(savedId), [savedId]);
  const unchanged = value.trim().toLowerCase() === savedId;

  const save = async () => {
    const parsed = driverUpiSchema.safeParse({ upiId: value });
    if (!parsed.success) {
      setError(t('upiInvalid'));
      return;
    }
    setSaving(true);
    setServerError(undefined);
    try {
      q.setData(await api.me.saveDriverUpi(parsed.data.upiId));
      setValue(parsed.data.upiId);
    } catch (e) {
      setServerError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const saved = !!savedId && unchanged;
  return (
    <Screen footer={q.data ? <Button title={t(saved ? 'saved' : 'save')} iconLeft={saved ? 'check' : undefined} loading={saving} disabled={unchanged} onPress={save} /> : undefined}>
      <BackButton />
      <AppText variant="h1" accessibilityRole="header">{t('myUpi')}</AppText>
      <AppText variant="body" color="textMuted">{t('myUpiSub')}</AppText>
      {q.loading ? (
        <CardSkeleton />
      ) : !q.data ? (
        <ErrorState message={q.error ?? t('somethingWrong')} onRetry={q.refetch} />
      ) : (
        <>
          <TextField
            label={t('myUpi')}
            placeholder="9876543210@ybl"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            value={value}
            onChangeText={(v) => {
              setValue(v);
              setError(undefined);
            }}
            onSubmitEditing={save}
            error={error}
            hint={t('upiHint')}
          />
          {serverError ? <Banner icon="alert-circle" tint="red" failed title={serverError} /> : null}
          {saved ? (
            <Card style={{ gap: space.sm }}>
              <AppText variant="bodyStrong" align="center">{t('testMyQr')}</AppText>
              {/* No amount here: this one is only for checking that the right name appears. */}
              <UpiQr text={upiPayLink({ upiId: savedId, name: user?.name, note: 'GoodsKart' })} label={t('testMyQr')} />
              <AppText variant="small" color="textMuted" align="center">{t('testMyQrSub')}</AppText>
            </Card>
          ) : null}
        </>
      )}
    </Screen>
  );
}
