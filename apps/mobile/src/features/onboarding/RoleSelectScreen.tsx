import type { AppRole } from '@goodskart/shared-types';
import { indianPhoneSchema } from '@goodskart/validation';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { AppText, Banner, Button, ChoiceRow, Screen, StepBar, TextField, TopRow } from '@/components/ui';
import { LangToggle, useT } from '@/i18n';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errorCode } from '@/features/auth/phone-challenge';
import { errorMessage } from '@/lib/use-api';
import { space } from '@/theme';

/** After sign-up: driver or supplier, the person's name, and the mobile number when they joined with Google. */
export function RoleSelectScreen() {
  const t = useT();
  const { user, signIn, signOut, setUser } = useAuth();
  const [needsPhone] = useState(!user?.phone);
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<AppRole | undefined>(user?.role === 'DRIVER' || user?.role === 'SUPPLIER' ? user.role : undefined);
  const [name, setName] = useState(user?.name ?? '');
  const [errors, setErrors] = useState<{ role?: string; name?: string; phone?: string }>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();

  const next = async () => {
    const number = indianPhoneSchema.safeParse(phone);
    const e = {
      role: role ? undefined : t('pickRole'),
      name: name.trim().length >= 2 ? undefined : t('nameRequired'),
      phone: !needsPhone || number.success ? undefined : t('phoneInvalid'),
    };
    setErrors(e);
    if (e.role || e.name || e.phone || !role) return;
    setLoading(true);
    setError(undefined);
    try {
      const newPhone = needsPhone && !user?.phone ? number.data : undefined;
      if (name.trim() !== user?.name || newPhone) setUser(await api.me.update({ name: name.trim(), phone: newPhone }));
      // The server re-issues tokens so the new role is inside the access token.
      if (user?.role !== role) await signIn(await api.me.selectRole(role));
      router.replace(role === 'DRIVER' ? '/onboarding/driver' : '/onboarding/supplier');
    } catch (err) {
      if (errorCode(err) === 'PHONE_TAKEN') setErrors({ phone: t('phoneTakenGoogle') });
      else setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen
      footer={
        <View style={{ gap: space.sm }}>
          <Button title={t('continue')} loading={loading} onPress={next} />
          <AppText variant="caption" color="textMuted" align="center">{t('docsLater')}</AppText>
        </View>
      }>
      <TopRow right={<LangToggle />} />
      <StepBar step={1} total={2} />
      <AppText variant="h1">{t('whoAreYou')}</AppText>
      <ChoiceRow icon="truck" title={t('iDrive')} subtitle={t('iDriveSub')} selected={role === 'DRIVER'} onPress={() => { setRole('DRIVER'); setErrors((x) => ({ ...x, role: undefined })); }} />
      <ChoiceRow icon="package" title={t('iSend')} subtitle={t('iSendSub')} selected={role === 'SUPPLIER'} onPress={() => { setRole('SUPPLIER'); setErrors((x) => ({ ...x, role: undefined })); }} />
      {errors.role ? <AppText variant="small" color="danger">{errors.role}</AppText> : null}
      <AppText variant="caption" color="textMuted">{t('roleLocked')}</AppText>
      <TextField label={t('yourName')} autoCapitalize="words" value={name} onChangeText={(v) => { setName(v); setErrors((x) => ({ ...x, name: undefined })); }} error={errors.name} />
      {needsPhone ? (
        <TextField
          label={t('mobileNumber')}
          prefix="+91"
          keyboardType="phone-pad"
          inputMode="numeric"
          autoComplete={(Platform.OS === 'web' ? 'tel-national' : 'tel') as 'tel'}
          maxLength={10}
          value={phone}
          onChangeText={(v) => { setPhone(v.replace(/\D/g, '')); setErrors((x) => ({ ...x, phone: undefined })); }}
          error={errors.phone}
          hint={t('phoneWhy')}
        />
      ) : null}
      {needsPhone ? (
        <Pressable onPress={async () => { await signOut(); router.replace('/welcome'); }} hitSlop={10} accessibilityRole="button">
          <AppText variant="smallStrong" color="primary">{t('otherAccount')}</AppText>
        </Pressable>
      ) : null}
      {error ? <Banner icon="alert-circle" tint="red" title={error} /> : null}
    </Screen>
  );
}
