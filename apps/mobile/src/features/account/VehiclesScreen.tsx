import { type TruckType, type Vehicle, type VerificationStatus } from '@goodskart/shared-types';
import { vehicleNumberSchema, vehicleSchema } from '@goodskart/validation';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { TruckPhoto } from '@/components/domain';
import { pickImages } from '@/lib/pick-image';
import { AppText, BackButton, Banner, Button, Card, CardSkeleton, ChipGroup, EmptyState, ErrorState, PageTitle, Screen, StatusPill, TextField } from '@/components/ui';
import { useI18n } from '@/i18n';
import { truckLabel } from '@/i18n/labels';
import { api } from '@/lib/api';
import { TRUCK_OPTIONS } from '@/lib/constants';
import { errorMessage, useApi } from '@/lib/use-api';
import { space, type Tint } from '@/theme';
import { registryPill } from '../verification/RecordCheck';
import { useForm } from './useForm';

export const verificationTint: Record<VerificationStatus, Tint> = { PENDING: 'amber', APPROVED: 'green', REJECTED: 'red' };

/** Account > My trucks (driver): each truck with its review status and record check. Tap a truck to verify it. */
export function VehiclesScreen() {
  const { t } = useI18n();
  const q = useApi(() => api.me.vehicles());
  const [adding, setAdding] = useState(false);
  const [actionError, setActionError] = useState<string>();

  const act = async (fn: () => Promise<unknown>) => {
    setActionError(undefined);
    try {
      await fn();
      await q.refetch();
    } catch (e) {
      setActionError(errorMessage(e));
    }
  };

  return (
    <Screen refreshing={q.refreshing} onRefresh={q.refetch}>
      <BackButton />
      <PageTitle title={t('myTrucks')} right={!adding ? <Button title={t('addTruckBtn')} size="sm" iconLeft="plus" onPress={() => setAdding(true)} /> : undefined} />
      {adding ? (
        <VehicleForm
          onCreated={async (v) => {
            setAdding(false);
            await q.refetch();
            router.push(`/account/vehicle/${v.id}`);
          }}
          onCancel={() => setAdding(false)}
        />
      ) : null}
      {actionError ? <Banner icon="alert-circle" tint="red" failed title={actionError} /> : null}
      {q.loading ? (
        <CardSkeleton />
      ) : q.error ? (
        <ErrorState message={q.error} onRetry={q.refetch} />
      ) : !q.data?.length && !adding ? (
        <EmptyState icon="truck" title={t('noTrucksYet')} message={t('noTrucksYetSub')} actionLabel={t('addTruckBtn')} onAction={() => setAdding(true)} />
      ) : (
        q.data?.map((v) => (
          <VehicleCard
            key={v.id}
            v={v}
            onOpen={() => router.push(`/account/vehicle/${v.id}`)}
            onPhoto={() => act(async () => { const [p] = await pickImages(); if (p) await api.me.setVehiclePhoto(v.id, p.file); })}
            onPrimary={() => act(() => api.me.updateVehicle(v.id, { isPrimary: true }))}
            onDelete={() => act(() => api.me.deleteVehicle(v.id))}
          />
        ))
      )}
    </Screen>
  );
}

function VehicleCard({ v, onOpen, onPhoto, onPrimary, onDelete }: { v: Vehicle; onOpen: () => void; onPhoto: () => void; onPrimary: () => void; onDelete: () => void }) {
  const { t } = useI18n();
  const pill = registryPill(v.registryCheck, v.registrySource);
  return (
    <Card style={{ gap: space.sm }} onPress={onOpen}>
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <TruckPhoto url={v.photoUrl} size={72} />
        <View style={{ flex: 1, gap: space.xs }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
            <AppText variant="bodyStrong" style={{ flex: 1 }}>{v.registrationNumber}</AppText>
            {v.isPrimary ? <StatusPill label={t('primary')} tint="blue" /> : null}
          </View>
          <AppText variant="small" color="textMuted">{`${truckLabel(t, v.truckType)} · ${t('tonnes', { n: v.capacityTonnes })}${v.make ? ` · ${v.make} ${v.model ?? ''}` : ''}`}</AppText>
          <View style={{ flexDirection: 'row', gap: space.xs, flexWrap: 'wrap' }}>
            <StatusPill label={t(`vs_${v.status}`)} tint={verificationTint[v.status]} />
            <StatusPill label={t(pill.label)} tint={pill.tint} />
          </View>
          {v.status === 'REJECTED' && v.reviewNote ? <AppText variant="small" color="danger">{t('rejectedReason', { reason: v.reviewNote })}</AppText> : null}
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
        {v.status !== 'APPROVED' ? <Button title={t('openVerify')} size="sm" iconLeft="shield" fullWidth={false} onPress={onOpen} /> : null}
        <Button title={v.photoUrl ? t('changePhoto') : t('addPhoto')} size="sm" variant="secondary" iconLeft="camera" fullWidth={false} onPress={onPhoto} />
        {!v.isPrimary ? <Button title={t('makePrimary')} size="sm" variant="secondary" fullWidth={false} onPress={onPrimary} /> : null}
        <Button title={t('remove')} size="sm" variant="ghost" iconLeft="trash-2" fullWidth={false} onPress={onDelete} />
      </View>
    </Card>
  );
}

/** Step 0: number (format checked as you type), category and capacity. RC and record check come next. */
function VehicleForm({ onCreated, onCancel }: { onCreated: (v: Vehicle) => Promise<void>; onCancel: () => void }) {
  const { t } = useI18n();
  const f = useForm(vehicleSchema, { registrationNumber: '', truckType: '' as TruckType | '', capacityTonnes: '' }, async (d) => {
    await onCreated(await api.me.addVehicle(d));
  });
  const formatOk = f.form.registrationNumber.length >= 6 && vehicleNumberSchema.safeParse(f.form.registrationNumber).success;
  return (
    <Card style={{ gap: space.md }}>
      <TextField
        label={t('truckNumber')}
        placeholder="MH12AB1234"
        autoCapitalize="characters"
        value={f.form.registrationNumber}
        onChangeText={(v) => f.set('registrationNumber', v)}
        error={f.errors.registrationNumber}
        hint={formatOk ? t('numberFormatOk') : undefined}
      />
      <ChipGroup label={t('truckCategory')} options={TRUCK_OPTIONS.map((o) => ({ ...o, label: truckLabel(t, o.value) }))} value={f.form.truckType || undefined} onChange={(v) => f.set('truckType', v)} error={f.errors.truckType} />
      <TextField label={t('capacityTonnes')} keyboardType="decimal-pad" value={f.form.capacityTonnes} onChangeText={(v) => f.set('capacityTonnes', v)} error={f.errors.capacityTonnes} />
      {f.serverError ? <Banner icon="alert-circle" tint="red" failed title={f.serverError} /> : null}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <View style={{ flex: 1 }}><Button title={t('cancel')} variant="secondary" onPress={onCancel} /></View>
        <View style={{ flex: 1 }}><Button title={t('saveAndContinue')} loading={f.saving} onPress={f.onSubmit} /></View>
      </View>
    </Card>
  );
}
