import { licenceUpdateSchema } from '@goodskart/validation';
import { useEffect } from 'react';
import { AppText, BackButton, Banner, Button, Card, CardSkeleton, ErrorState, PageTitle, Screen, StatusPill, TextField } from '@/components/ui';
import { useI18n } from '@/i18n';
import { kycText } from '@/i18n/labels';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/use-api';
import { space, type Tint } from '@/theme';
import { useForm } from '../account/useForm';
import { RecordCheck } from './RecordCheck';
import { DocUploadCard } from './VehicleVerifyScreen';

const kycTint: Record<string, Tint> = { NOT_STARTED: 'amber', SUBMITTED: 'amber', VERIFIED: 'green', REJECTED: 'red' };

/** Driving licence: record check (when configured), licence upload, and correcting the number or expiry. */
export function LicenceScreen() {
  const { t } = useI18n();
  const { user, reload } = useAuth();
  const q = useApi(() => api.me.licence());
  const l = q.data;
  const verified = user?.kycStatus === 'VERIFIED';

  const f = useForm(licenceUpdateSchema, { licenseNumber: '', licenseExpiry: '' }, async (d) => {
    q.setData(await api.me.updateLicence(d));
    await reload();
  });
  useEffect(() => {
    if (l) f.setForm({ licenseNumber: l.licenceNumber, licenseExpiry: l.licenceExpiry ?? '' });
  }, [l?.licenceNumber, l?.licenceExpiry]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Screen refreshing={q.refreshing} onRefresh={q.refetch}>
      <BackButton />
      {q.loading ? (
        <CardSkeleton />
      ) : q.error || !l ? (
        <ErrorState message={q.error ?? ''} onRetry={q.refetch} />
      ) : (
        <>
          <PageTitle eyebrow={t('verifyLicenceKicker')} title={t('drivingLicence')} subtitle={l.licenceNumber} right={user ? <StatusPill label={kycText(t, user.kycStatus, user.hasProof)} tint={kycTint[user.kycStatus]} /> : undefined} />

          <RecordCheck
            kind="DRIVING_LICENCE"
            check={l.registryCheck}
            source={l.registrySource}
            checkedAt={l.registryCheckedAt}
            details={l.registryDetails}
            start={(body) => api.me.verifyLicence(body)}
            onResult={q.refetch}
          />

          <DocUploadCard title={t('step2Dl')} button={t('uploadDl')} docs={l.documents} upload={(file) => api.me.uploadDocument({ type: 'DRIVING_LICENCE', file, number: l.licenceNumber })} onDone={async () => { await q.refetch(); await reload(); }} />

          <Card style={{ gap: space.md }}>
            <AppText variant="h3">{t('step3Details')}</AppText>
            <AppText variant="small" color="textMuted">{t('detailsSub')}</AppText>
            <TextField
              label={t('licenceNumber')}
              autoCapitalize="characters"
              editable={!verified}
              value={f.form.licenseNumber}
              onChangeText={(x) => f.set('licenseNumber', x)}
              error={f.errors.licenseNumber}
              hint={verified ? t('licenceLocked') : f.form.licenseNumber.replace(/[\s-]/g, '').toUpperCase() !== l.licenceNumber ? t('changeNumberWarn') : undefined}
            />
            <TextField label={t('licenceExpiry')} optional placeholder="2032-05-01" value={f.form.licenseExpiry} onChangeText={(x) => f.set('licenseExpiry', x)} error={f.errors.licenseExpiry} />
            {f.serverError ? <Banner icon="alert-circle" tint="red" failed title={f.serverError} /> : null}
            {f.saved ? <Banner icon="check" tint="green" title={t('detailsSaved')} /> : null}
            <Button title={t('save')} loading={f.saving} onPress={f.onSubmit} />
          </Card>
        </>
      )}
    </Screen>
  );
}
