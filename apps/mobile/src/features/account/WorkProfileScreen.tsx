import type { DriverProfile, SupplierProfile } from '@goodskart/shared-types';
import { driverProfileSchema, supplierProfileSchema } from '@goodskart/validation';
import { View } from 'react-native';
import { BackButton, Banner, Button, CardSkeleton, ChipGroup, ErrorState, PageTitle, Screen, SelectField, TextField } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { GOODS_CATEGORIES, INDIAN_STATES } from '@/lib/constants';
import { useApi } from '@/lib/use-api';
import { space } from '@/theme';
import { KycStatusCard } from './KycStatusCard';
import { useForm } from './useForm';

/** Account > Business details (supplier) or Licence and base (driver). */
export function WorkProfileScreen() {
  const { user } = useAuth();
  const isDriver = user?.role === 'DRIVER';
  const q = useApi<SupplierProfile | DriverProfile>(() => (isDriver ? api.me.driverProfile() : api.me.supplierProfile()), [isDriver]);

  return (
    <Screen refreshing={q.refreshing} onRefresh={q.refetch}>
      <BackButton />
      <PageTitle eyebrow="Account" title={isDriver ? 'Licence and base' : 'Business details'} />
      {q.loading ? <CardSkeleton lines={5} /> : q.error ? <ErrorState message={q.error} onRetry={q.refetch} /> : isDriver ? (
        <DriverForm profile={q.data as DriverProfile} onSaved={q.refetch} />
      ) : (
        <SupplierForm profile={q.data as SupplierProfile} onSaved={q.refetch} />
      )}
    </Screen>
  );
}

function SupplierForm({ profile, onSaved }: { profile: SupplierProfile; onSaved: () => Promise<void> }) {
  const { reload } = useAuth();
  const f = useForm(supplierProfileSchema, { businessName: profile.businessName, gstin: profile.gstin ?? '', goodsCategory: profile.goodsCategory ?? '' }, async (d) => {
    await api.me.saveSupplierProfile({ ...d, gstin: d.gstin || undefined });
    await Promise.all([onSaved(), reload()]);
  });
  return (
    <View style={{ gap: space.lg }}>
      <KycStatusCard status={profile.kycStatus} hasProof={profile.hasProof} note={profile.kycNote} />
      <TextField label="Business name" icon="briefcase" autoCapitalize="words" value={f.form.businessName} onChangeText={(v) => f.set('businessName', v)} error={f.errors.businessName} />
      <TextField label="GSTIN" optional icon="file-text" autoCapitalize="characters" maxLength={15} value={f.form.gstin} onChangeText={(v) => f.set('gstin', v)} error={f.errors.gstin} />
      <ChipGroup label="What do you usually ship?" options={GOODS_CATEGORIES} value={f.form.goodsCategory || undefined} onChange={(v) => f.set('goodsCategory', v)} error={f.errors.goodsCategory} />
      {f.serverError ? <Banner icon="alert-circle" tint="red" failed title="Couldn't save" message={f.serverError} /> : null}
      <Button title={f.saved ? 'Saved' : 'Save changes'} iconLeft={f.saved ? 'check' : undefined} loading={f.saving} onPress={f.onSubmit} />
    </View>
  );
}

function DriverForm({ profile, onSaved }: { profile: DriverProfile; onSaved: () => Promise<void> }) {
  const { reload } = useAuth();
  const f = useForm(
    driverProfileSchema,
    { licenseNumber: profile.licenseNumber, licenseExpiry: profile.licenseExpiry ?? '', baseCity: profile.city, baseState: profile.state },
    async (d) => {
      await api.me.saveDriverProfile(d);
      await Promise.all([onSaved(), reload()]);
    },
  );
  return (
    <View style={{ gap: space.lg }}>
      <KycStatusCard status={profile.kycStatus} hasProof={profile.hasProof} note={profile.kycNote} />
      <TextField label="Driving licence number" icon="credit-card" autoCapitalize="characters" value={f.form.licenseNumber} onChangeText={(v) => f.set('licenseNumber', v)} error={f.errors.licenseNumber} />
      <TextField label="Licence valid until" optional placeholder="YYYY-MM-DD" icon="calendar" maxLength={10} value={f.form.licenseExpiry} onChangeText={(v) => f.set('licenseExpiry', v)} error={f.errors.licenseExpiry} />
      <TextField label="Base city" icon="map-pin" autoCapitalize="words" value={f.form.baseCity} onChangeText={(v) => f.set('baseCity', v)} error={f.errors.baseCity} />
      <SelectField label="Base state" value={f.form.baseState || undefined} options={INDIAN_STATES} onChange={(v) => f.set('baseState', v)} error={f.errors.baseState} />
      {f.serverError ? <Banner icon="alert-circle" tint="red" failed title="Couldn't save" message={f.serverError} /> : null}
      <Button title={f.saved ? 'Saved' : 'Save changes'} iconLeft={f.saved ? 'check' : undefined} loading={f.saving} onPress={f.onSubmit} />
    </View>
  );
}
