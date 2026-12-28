import type { TruckType } from '@goodskart/shared-types';
import { driverOnboardingSchema, fieldErrors } from '@goodskart/validation';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { CityField } from '@/components/domain';
import { AppText, Banner, Button, ChipGroup, Screen, StepBar, TextField, TopRow } from '@/components/ui';
import { useT } from '@/i18n';
import { truckLabel } from '@/i18n/labels';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { TRUCK_OPTIONS, USUAL_CAPACITY_T } from '@/lib/constants';
import { errorMessage } from '@/lib/use-api';
import { space } from '@/theme';

const TRUCK_FIELDS = ['registrationNumber', 'truckType', 'capacityTonnes'];

/** Sign-up step 4 (driver), in two short screens: the truck, then licence number and home city. Document photos come later. */
export function DriverOnboardingScreen() {
  const t = useT();
  const { reload } = useAuth();
  const [part, setPart] = useState<1 | 2>(1);
  const [form, setForm] = useState({ registrationNumber: '', truckType: '' as TruckType | '', capacityTonnes: '', licenseNumber: '', licenseExpiry: '', baseCity: '', baseState: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: '' }));
  };

  const submit = async () => {
    setServerError(undefined);
    const parsed = driverOnboardingSchema.safeParse(form);
    const errs = parsed.success ? {} : fieldErrors(parsed.error);
    if (part === 1) {
      const truckErrs = Object.fromEntries(Object.entries(errs).filter(([k]) => TRUCK_FIELDS.includes(k)));
      setErrors(truckErrs);
      if (!Object.keys(truckErrs).length) setPart(2);
      return;
    }
    if (!parsed.success) return setErrors(errs);
    const { registrationNumber, truckType, capacityTonnes, ...profile } = parsed.data;
    setLoading(true);
    try {
      await api.me.saveDriverProfile(profile);
      // Safe to retry: skip the vehicle if an earlier attempt already saved it.
      const existing = await api.me.vehicles();
      if (!existing.some((v) => v.registrationNumber === registrationNumber)) await api.me.addVehicle({ registrationNumber, truckType, capacityTonnes, isPrimary: true });
      await reload();
      router.replace('/home');
    } catch (e) {
      setServerError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen footer={<Button title={part === 1 ? t('next') : t('startUsing')} loading={loading} onPress={submit} />}>
      <TopRow back onBack={() => (part === 2 ? setPart(1) : router.replace('/role'))} />
      <StepBar step={2} total={2} label={`${part} / 2`} />
      {part === 1 ? (
        <>
          <View style={{ gap: space.xs }}>
            <AppText variant="h1">{t('setupTruckTitle')}</AppText>
            <AppText variant="body" color="textMuted">{t('setupTruckSub')}</AppText>
          </View>
          <TextField label={t('truckNumber')} placeholder="MH12AB1234" autoCapitalize="characters" value={form.registrationNumber} onChangeText={(v) => set('registrationNumber', v)} error={errors.registrationNumber} />
          <ChipGroup label={t('truckType')} options={TRUCK_OPTIONS.map((o) => ({ ...o, label: truckLabel(t, o.value) }))} value={form.truckType || undefined} onChange={(v) => {
            set('truckType', v);
            // Pre-fill the usual capacity unless the driver already typed their own.
            if (!form.capacityTonnes || Object.values(USUAL_CAPACITY_T).includes(form.capacityTonnes)) set('capacityTonnes', USUAL_CAPACITY_T[v]);
          }} error={errors.truckType} />
          <TextField label={t('capacity')} placeholder="9" keyboardType="decimal-pad" value={form.capacityTonnes} onChangeText={(v) => set('capacityTonnes', v)} error={errors.capacityTonnes} hint={form.truckType ? t('capacityUsualHint') : undefined} />
        </>
      ) : (
        <>
          <View style={{ gap: space.xs }}>
            <AppText variant="h1">{t('setupLicenceTitle')}</AppText>
            <AppText variant="body" color="textMuted">{t('setupLicenceSub')}</AppText>
          </View>
          <TextField label={t('licenceNumber')} placeholder="MH1220110012345" autoCapitalize="characters" value={form.licenseNumber} onChangeText={(v) => set('licenseNumber', v)} error={errors.licenseNumber} />
          <CityField label={t('homeCity')} city={form.baseCity} state={form.baseState} placeholder={t('chooseCity')} onChange={(c) => { set('baseCity', c.city); set('baseState', c.state); }} error={errors.baseCity || errors.baseState} />
        </>
      )}
      {serverError ? <Banner icon="alert-circle" tint="red" failed title={serverError} /> : null}
    </Screen>
  );
}
