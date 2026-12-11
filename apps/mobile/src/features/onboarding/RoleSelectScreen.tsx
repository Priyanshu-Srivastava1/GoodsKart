import type { AppRole } from '@goodskart/shared-types';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Banner, Button, ChoiceRow, Screen, StepBar, TextField, TopRow } from '@/components/ui';
import { LangToggle, useT } from '@/i18n';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/use-api';
import { space } from '@/theme';

/** Sign-up step 3: driver or supplier, and the person's name. */
export function RoleSelectScreen() {
  const t = useT();
  const { user, signIn, setUser } = useAuth();
  const [role, setRole] = useState<AppRole | undefined>(user?.role === 'DRIVER' || user?.role === 'SUPPLIER' ? user.role : undefined);
  const [name, setName] = useState(user?.name ?? '');
  const [errors, setErrors] = useState<{ role?: string; name?: string }>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();

  const next = async () => {
    const e = { role: role ? undefined : t('pickRole'), name: name.trim().length >= 2 ? undefined : t('nameRequired') };
    setErrors(e);
    if (e.role || e.name || !role) return;
    setLoading(true);
    setError(undefined);
    try {
      if (name.trim() !== user?.name) setUser(await api.me.update({ name: name.trim() }));
      // The server re-issues tokens so the new role is inside the access token.
      if (user?.role !== role) await signIn(await api.me.selectRole(role));
      router.replace(role === 'DRIVER' ? '/onboarding/driver' : '/onboarding/supplier');
    } catch (err) {
      setError(errorMessage(err));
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
      <StepBar step={3} total={4} />
      <AppText variant="h1">{t('whoAreYou')}</AppText>
      <ChoiceRow icon="truck" title={t('iDrive')} subtitle={t('iDriveSub')} selected={role === 'DRIVER'} onPress={() => { setRole('DRIVER'); setErrors((x) => ({ ...x, role: undefined })); }} />
      <ChoiceRow icon="package" title={t('iSend')} subtitle={t('iSendSub')} selected={role === 'SUPPLIER'} onPress={() => { setRole('SUPPLIER'); setErrors((x) => ({ ...x, role: undefined })); }} />
      {errors.role ? <AppText variant="small" color="danger">{errors.role}</AppText> : null}
      <AppText variant="caption" color="textMuted">{t('roleLocked')}</AppText>
      <TextField label={t('yourName')} autoCapitalize="words" value={name} onChangeText={(v) => { setName(v); setErrors((x) => ({ ...x, name: undefined })); }} error={errors.name} />
      {error ? <Banner icon="alert-circle" tint="red" title={error} /> : null}
    </Screen>
  );
}
