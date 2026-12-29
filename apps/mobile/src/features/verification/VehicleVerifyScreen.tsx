import { type DocumentRecord, type TruckType, type Vehicle } from '@goodskart/shared-types';
import { vehicleUpdateSchema } from '@goodskart/validation';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { AppText, BackButton, Banner, Button, Card, CardSkeleton, ChipGroup, ErrorState, PageTitle, Screen, StatusPill, TextField } from '@/components/ui';
import { useI18n } from '@/i18n';
import { truckLabel } from '@/i18n/labels';
import { api } from '@/lib/api';
import { truckOptionsFor } from '@/lib/constants';
import { pickDocumentFile } from '@/lib/pick-image';
import { errorMessage, useApi } from '@/lib/use-api';
import { space, type Tint } from '@/theme';
import { useForm } from '../account/useForm';
import { RecordCheck } from './RecordCheck';

export const vehicleStatusTint: Record<Vehicle['status'], Tint> = { PENDING: 'amber', APPROVED: 'green', REJECTED: 'red' };
const docTint: Record<DocumentRecord['status'], Tint> = { PENDING: 'amber', APPROVED: 'green', REJECTED: 'red' };

/**
 * One truck, verified in three steps: (1) consent + government record check when a provider is
 * configured, (2) RC upload (always possible, required for manual review), (3) the driver confirms
 * or corrects the details they entered. Only an admin approves the truck.
 */
export function VehicleVerifyScreen() {
  const { t } = useI18n();
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useApi(async () => {
    const [vehicles, docs] = await Promise.all([api.me.vehicles(), api.me.documents()]);
    const vehicle = vehicles.find((v) => v.id === id);
    if (!vehicle) throw new Error('Truck not found');
    return { vehicle, rcDocs: docs.filter((d) => d.type === 'VEHICLE_RC' && d.vehicleId === id) };
  }, [id]);
  const v = q.data?.vehicle;

  return (
    <Screen refreshing={q.refreshing} onRefresh={q.refetch}>
      <BackButton />
      {q.loading ? (
        <CardSkeleton />
      ) : q.error || !v ? (
        <ErrorState message={q.error ?? 'Truck not found'} onRetry={q.refetch} />
      ) : (
        <>
          <PageTitle eyebrow={t('openVerify')} title={v.registrationNumber} subtitle={`${truckLabel(t, v.truckType)} · ${t('tonnes', { n: v.capacityTonnes })}`} right={<StatusPill label={t(`vs_${v.status}`)} tint={vehicleStatusTint[v.status]} />} />
          {v.status === 'REJECTED' && v.reviewNote ? <Banner icon="alert-circle" tint="red" title={t('vs_REJECTED')} message={t('rejectedReason', { reason: v.reviewNote })} /> : null}

          <RecordCheck
            kind="VEHICLE_RC"
            check={v.registryCheck}
            source={v.registrySource}
            checkedAt={v.registryCheckedAt}
            details={v.registryDetails}
            start={(body) => api.me.verifyVehicle(v.id, body)}
            onResult={q.refetch}
          />

          <DocUploadCard title={t('step2Rc')} button={t('uploadRc')} docs={q.data?.rcDocs ?? []} upload={(file) => api.me.uploadDocument({ type: 'VEHICLE_RC', file, vehicleId: v.id, number: v.registrationNumber })} onDone={q.refetch} />

          <DetailsCard v={v} onSaved={q.refetch} />
        </>
      )}
    </Screen>
  );
}

/** Upload card shared by the RC and licence pages: status and reason for each file sent. */
export function DocUploadCard({ title, button, docs, upload, onDone }: { title: string; button: string; docs: DocumentRecord[]; upload: (file: NonNullable<Awaited<ReturnType<typeof pickDocumentFile>>>) => Promise<unknown>; onDone: () => Promise<void> }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const go = async () => {
    setError(undefined);
    const file = await pickDocumentFile();
    if (!file) return;
    setBusy(true);
    try {
      await upload(file);
      await onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={{ gap: space.md }}>
      <AppText variant="h3">{title}</AppText>
      {docs.length === 0 ? <AppText variant="small" color="textMuted">{t('noFileYet')}</AppText> : null}
      {docs.map((d) => (
        <View key={d.id} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <AppText variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{d.fileName}</AppText>
            <StatusPill label={t(`doc_${d.status}`)} tint={docTint[d.status]} />
          </View>
          {d.status === 'REJECTED' && d.reviewNote ? <AppText variant="small" color="danger">{t('rejectedReason', { reason: d.reviewNote })}</AppText> : null}
        </View>
      ))}
      {error ? <Banner icon="alert-circle" tint="red" title={error} /> : null}
      <Button title={docs.length ? t('uploadAnother') : button} iconLeft="upload" variant={docs.length ? 'secondary' : 'primary'} loading={busy} onPress={go} />
    </Card>
  );
}

function DetailsCard({ v, onSaved }: { v: Vehicle; onSaved: () => Promise<void> }) {
  const { t } = useI18n();
  const initial = () => ({
    registrationNumber: v.registrationNumber,
    truckType: v.truckType as TruckType | '',
    capacityTonnes: String(v.capacityTonnes),
    make: v.make ?? '',
    model: v.model ?? '',
  });
  const f = useForm(vehicleUpdateSchema, initial(), async (d) => {
    await api.me.updateVehicle(v.id, d);
    await onSaved();
  });
  // Show fresh values after a record check or a save elsewhere.
  useEffect(() => f.setForm(initial()), [v.id, v.registrationNumber, v.make, v.model, v.truckType, v.capacityTonnes]); // eslint-disable-line react-hooks/exhaustive-deps
  const rec = v.registryCheck === 'MATCHED' ? v.registryDetails : null;
  const locked = v.status === 'APPROVED';

  return (
    <Card style={{ gap: space.md }}>
      <AppText variant="h3">{t('step3Details')}</AppText>
      <AppText variant="small" color="textMuted">{t('detailsSub')}</AppText>
      <TextField
        label={t('truckNumber')}
        autoCapitalize="characters"
        editable={!locked}
        value={f.form.registrationNumber}
        onChangeText={(x) => f.set('registrationNumber', x)}
        error={f.errors.registrationNumber}
        hint={locked ? t('approvedLocked') : f.form.registrationNumber.replace(/[\s-]/g, '').toUpperCase() !== v.registrationNumber ? t('changeNumberWarn') : undefined}
      />
      <ChipGroup label={t('truckCategory')} options={truckOptionsFor(v.truckType).map((o) => ({ ...o, label: truckLabel(t, o.value) }))} value={f.form.truckType || undefined} onChange={(x) => f.set('truckType', x)} error={f.errors.truckType} />
      <TextField label={t('capacityTonnes')} keyboardType="decimal-pad" value={f.form.capacityTonnes} onChangeText={(x) => f.set('capacityTonnes', x)} error={f.errors.capacityTonnes} />
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <View style={{ flex: 1 }}><TextField label={t('makeLabel')} optional value={f.form.make} onChangeText={(x) => f.set('make', x)} /></View>
        <View style={{ flex: 1 }}><TextField label={t('modelLabel')} optional value={f.form.model} onChangeText={(x) => f.set('model', x)} /></View>
      </View>
      {rec && (rec.manufacturer || rec.model) && (rec.manufacturer !== f.form.make || rec.model !== f.form.model) ? (
        <Button title={t('useRecordValues')} size="sm" variant="secondary" iconLeft="copy" onPress={() => f.setForm((x) => ({ ...x, make: rec.manufacturer ?? x.make, model: rec.model ?? x.model }))} />
      ) : null}
      {f.serverError ? <Banner icon="alert-circle" tint="red" title={f.serverError} /> : null}
      {f.saved ? <Banner icon="check" tint="green" title={t('detailsSaved')} /> : null}
      <Button title={t('save')} loading={f.saving} onPress={f.onSubmit} />
    </Card>
  );
}
