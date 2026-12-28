import { updateMeSchema } from '@goodskart/validation';
import { BackButton, Banner, Button, PageTitle, Screen, TextField } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useForm } from './useForm';

/** Account > Personal details: name and email, saved to the user row. */
export function PersonalDetailsScreen() {
  const { user, reload } = useAuth();
  const f = useForm(updateMeSchema, { name: user?.name ?? '', email: user?.email ?? '' }, async (data) => {
    await api.me.update(data);
    await reload();
  });

  return (
    <Screen footer={<Button title={f.saved ? 'Saved' : 'Save changes'} iconLeft={f.saved ? 'check' : undefined} loading={f.saving} onPress={f.onSubmit} />}>
      <BackButton />
      <PageTitle eyebrow="Account" title="Personal details" subtitle="Your mobile number is your login and can't be changed here." />
      <TextField label="Mobile number" value={user?.phone ? `+91 ${user.phone}` : ''} editable={false} icon="phone" />
      <TextField label="Full name" icon="user" autoCapitalize="words" value={f.form.name} onChangeText={(v) => f.set('name', v)} error={f.errors.name} />
      <TextField label="Email" optional icon="mail" keyboardType="email-address" autoCapitalize="none" value={f.form.email} onChangeText={(v) => f.set('email', v)} error={f.errors.email} hint="We send GST invoices and trip receipts here." />
      {f.serverError ? <Banner icon="alert-circle" tint="red" failed title="Couldn't save" message={f.serverError} /> : null}
    </Screen>
  );
}
