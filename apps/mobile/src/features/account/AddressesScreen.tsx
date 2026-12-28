import type { Address } from '@goodskart/shared-types';
import { addressSchema } from '@goodskart/validation';
import { useState } from 'react';
import { View } from 'react-native';
import { AppText, BackButton, Badge, Banner, Button, Card, CardSkeleton, EmptyState, ErrorState, PageTitle, Screen, SelectField, TextField } from '@/components/ui';
import { api } from '@/lib/api';
import { INDIAN_STATES } from '@/lib/constants';
import { errorMessage, useApi } from '@/lib/use-api';
import { space } from '@/theme';
import { useForm } from './useForm';

/** Account > Saved addresses: pickup and drop points the supplier uses often. */
export function AddressesScreen() {
  const q = useApi(() => api.me.addresses());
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
      <PageTitle eyebrow="Account" title="Saved addresses" right={!adding ? <Button title="Add" size="sm" iconLeft="plus" onPress={() => setAdding(true)} /> : undefined} />
      {adding ? <AddressForm onDone={async () => { setAdding(false); await q.refetch(); }} onCancel={() => setAdding(false)} /> : null}
      {actionError ? <Banner icon="alert-circle" tint="red" failed title="Couldn't update" message={actionError} /> : null}
      {q.loading ? (
        <CardSkeleton />
      ) : q.error ? (
        <ErrorState message={q.error} onRetry={q.refetch} />
      ) : !q.data?.length && !adding ? (
        <EmptyState icon="map-pin" title="No saved addresses" message="Save your warehouse or shop so booking a truck takes seconds." actionLabel="Add address" onAction={() => setAdding(true)} />
      ) : (
        q.data?.map((a) => <AddressCard key={a.id} a={a} onDefault={() => act(() => api.me.updateAddress(a.id, { isDefault: true }))} onDelete={() => act(() => api.me.deleteAddress(a.id))} />)
      )}
    </Screen>
  );
}

function AddressCard({ a, onDefault, onDelete }: { a: Address; onDefault: () => void; onDelete: () => void }) {
  return (
    <Card style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <AppText variant="bodyStrong" style={{ flex: 1 }}>{a.label}</AppText>
        {a.isDefault ? <Badge label="Default" tint="green" /> : null}
      </View>
      <AppText variant="small" color="textMuted">
        {[a.line1, a.line2, a.landmark, `${a.city}, ${a.state} ${a.pincode}`].filter(Boolean).join(', ')}
      </AppText>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {!a.isDefault ? <Button title="Make default" size="sm" variant="secondary" onPress={onDefault} /> : null}
        <Button title="Delete" size="sm" variant="ghost" iconLeft="trash-2" onPress={onDelete} />
      </View>
    </Card>
  );
}

function AddressForm({ onDone, onCancel }: { onDone: () => Promise<void>; onCancel: () => void }) {
  const f = useForm(addressSchema, { label: '', line1: '', landmark: '', city: '', state: '', pincode: '' }, async (d) => {
    await api.me.addAddress(d);
    await onDone();
  });
  return (
    <Card style={{ gap: space.md }}>
      <TextField label="Name" placeholder="e.g. Bhiwandi warehouse" value={f.form.label} onChangeText={(v) => f.set('label', v)} error={f.errors.label} />
      <TextField label="Address" placeholder="Building, street, area" value={f.form.line1} onChangeText={(v) => f.set('line1', v)} error={f.errors.line1} />
      <TextField label="Landmark" optional value={f.form.landmark} onChangeText={(v) => f.set('landmark', v)} error={f.errors.landmark} />
      <TextField label="City" autoCapitalize="words" value={f.form.city} onChangeText={(v) => f.set('city', v)} error={f.errors.city} />
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <View style={{ flex: 1.4 }}>
          <SelectField label="State" value={f.form.state || undefined} options={INDIAN_STATES} onChange={(v) => f.set('state', v)} error={f.errors.state} />
        </View>
        <View style={{ flex: 1 }}>
          <TextField label="PIN code" keyboardType="number-pad" maxLength={6} value={f.form.pincode} onChangeText={(v) => f.set('pincode', v)} error={f.errors.pincode} />
        </View>
      </View>
      {f.serverError ? <Banner icon="alert-circle" tint="red" failed title="Couldn't save" message={f.serverError} /> : null}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <View style={{ flex: 1 }}><Button title="Cancel" variant="secondary" onPress={onCancel} /></View>
        <View style={{ flex: 1 }}><Button title="Save" loading={f.saving} onPress={f.onSubmit} /></View>
      </View>
    </Card>
  );
}
