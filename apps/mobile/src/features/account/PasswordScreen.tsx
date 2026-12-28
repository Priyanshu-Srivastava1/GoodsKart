import { useState } from 'react';
import { newPasswordError } from '@/features/auth/password-check';
import { errorCode } from '@/features/auth/phone-challenge';
import { AppText, BackButton, Banner, Button, PasswordField, Screen } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/use-api';

/** Profile > Password: change it, or create the first one for an account that signs in with SMS codes. */
export function PasswordScreen() {
  const t = useT();
  const { user, reload } = useAuth();
  const [had] = useState(!!user?.hasPassword);
  const [form, setForm] = useState({ current: '', next: '', again: '' });
  const [errors, setErrors] = useState<{ current?: string; next?: string; again?: string }>({});
  const [serverError, setServerError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const set = (k: keyof typeof form) => (v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
    setSaved(false);
  };
  const eye = { showLabel: t('showPassword'), hideLabel: t('hidePassword') };

  const save = async () => {
    setServerError(undefined);
    const e = {
      current: had && !form.current ? t('passwordRequired') : undefined,
      next: newPasswordError(form.next, user?.phone, t),
      again: form.again === form.next ? undefined : t('passwordMismatch'),
    };
    setErrors(e);
    if (e.current || e.next || e.again) return;
    setSaving(true);
    try {
      await api.me.changePassword({ currentPassword: had ? form.current : undefined, newPassword: form.next });
      setForm({ current: '', next: '', again: '' });
      setSaved(true);
      await reload();
    } catch (err) {
      if (errorCode(err) === 'WRONG_PASSWORD') setErrors({ current: t('currentWrong') });
      else setServerError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen footer={<Button title={t(saved ? 'saved' : 'save')} iconLeft={saved ? 'check' : undefined} loading={saving} disabled={saved} onPress={save} />}>
      <BackButton />
      <AppText variant="h1" accessibilityRole="header">{t(had ? 'changePassword' : 'createPassword')}</AppText>
      <AppText variant="body" color="textMuted">{t('passwordOthersOut')}</AppText>
      {had ? <PasswordField {...eye} label={t('currentPassword')} autoComplete="current-password" value={form.current} onChangeText={set('current')} error={errors.current} /> : null}
      <PasswordField {...eye} label={t('newPassword')} autoComplete="new-password" value={form.next} onChangeText={set('next')} error={errors.next} hint={t('passwordHint')} />
      <PasswordField {...eye} label={t('confirmPassword')} autoComplete="new-password" value={form.again} onChangeText={set('again')} onSubmitEditing={save} error={errors.again} />
      {serverError ? <Banner icon="alert-circle" tint="red" failed title={serverError} /> : null}
    </Screen>
  );
}
