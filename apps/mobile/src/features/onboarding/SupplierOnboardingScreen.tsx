import { supplierProfileSchema } from '@goodskart/validation';
import { router } from 'expo-router';
import { View } from 'react-native';
import { AppText, Banner, Button, ChoiceRow, Screen, StepBar, TextField, TopRow } from '@/components/ui';
import { useT } from '@/i18n';
import { categoryText } from '@/i18n/labels';
import { api } from '@/lib/api';
import { GOODS_CATEGORIES } from '@/lib/constants';
import { space } from '@/theme';
import { useOnboardingForm } from './useOnboardingForm';

/** Sign-up step 4 (supplier): just the business name and what they send. GST, address and documents come later from Profile. */
export function SupplierOnboardingScreen() {
  const t = useT();
  const { form, set, errors, serverError, loading, onSubmit } = useOnboardingForm(supplierProfileSchema, { businessName: '', goodsCategory: '' }, async (profile) => {
    await api.me.saveSupplierProfile(profile);
  });

  return (
    <Screen footer={<Button title={t('startUsing')} loading={loading} onPress={onSubmit} />}>
      <TopRow back onBack={() => router.replace('/role')} />
      <StepBar step={4} total={4} />
      <View style={{ gap: space.xs }}>
        <AppText variant="h1">{t('setupTitleSupplier')}</AppText>
        <AppText variant="body" color="textMuted">{t('setupSubSupplier')}</AppText>
      </View>
      <TextField label={t('businessName')} placeholder="Sharma Traders" autoCapitalize="words" value={form.businessName} onChangeText={(v) => set('businessName', v)} error={errors.businessName} />
      <AppText variant="bodyStrong">{t('usuallySend')}</AppText>
      {GOODS_CATEGORIES.slice(0, 5).concat(GOODS_CATEGORIES.slice(-1)).map((c) => (
        <ChoiceRow key={c.value} icon={c.icon} title={categoryText(t, c.value)} selected={form.goodsCategory === c.value} onPress={() => set('goodsCategory', c.value)} />
      ))}
      {errors.goodsCategory ? <AppText variant="small" color="danger">{t('pickRole')}</AppText> : null}
      {serverError ? <Banner icon="alert-circle" tint="red" title={serverError} /> : null}
    </Screen>
  );
}
