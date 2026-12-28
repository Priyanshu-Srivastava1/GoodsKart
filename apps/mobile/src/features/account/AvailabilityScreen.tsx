import { addDaysISO, fieldErrors, preferredRouteSchema, todayIST } from '@goodskart/validation';
import { formatShortDate } from '@goodskart/shared-types';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { CityField, FilterChips } from '@/components/domain';
import { AppText, BackButton, Banner, Button, Card, CardSkeleton, ErrorState, ListRow, PageTitle, Screen, SectionHeader, TextField } from '@/components/ui';
import { api } from '@/lib/api';
import { errorMessage, useApi } from '@/lib/use-api';
import { space } from '@/theme';

/** Driver: where the truck is now, when it's free, own rate per km and preferred routes. Drives truck search and nearby loads. */
export function AvailabilityScreen() {
  const avail = useApi(() => api.me.availability());
  const routes = useApi(() => api.me.routes());
  const [city, setCity] = useState({ city: '', state: '' });
  const [from, setFrom] = useState<string>('');
  const [rate, setRate] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    const a = avail.data;
    if (!a) return;
    setCity({ city: a.currentCity ?? '', state: a.currentState ?? '' });
    setFrom(a.availableFrom ?? '');
    setRate(a.ratePerKm ? String(Math.round(a.ratePerKm / 100)) : '');
  }, [avail.data]);

  const today = todayIST();
  const save = async () => {
    setSaving(true);
    setError(undefined);
    setSaved(false);
    try {
      avail.setData(await api.me.updateAvailability({ ...(city.city ? { currentCity: city.city, currentState: city.state } : {}), availableFrom: from && from > today ? from : '', ratePerKm: rate }));
      setSaved(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen refreshing={avail.refreshing} onRefresh={() => { void avail.refetch(); void routes.refetch(); }}>
      <BackButton />
      <PageTitle eyebrow="Driver" title="Availability & routes" subtitle="Suppliers searching for trucks see where you are, when you're free and your rate." />
      {avail.loading ? (
        <CardSkeleton />
      ) : avail.error ? (
        <ErrorState message={avail.error} onRetry={avail.refetch} />
      ) : (
        <Card style={{ gap: space.md }}>
          <CityField label="Where is your truck now?" city={city.city} state={city.state} onChange={(c) => { setCity(c); setSaved(false); }} />
          <AppText variant="smallStrong">Free from</AppText>
          <FilterChips<string>
            required
            value={from && from > today ? from : today}
            onChange={(v) => { if (v) { setFrom(v === today ? '' : v); setSaved(false); } }}
            options={Array.from({ length: 8 }, (_, i) => addDaysISO(today, i)).map((d, i) => ({ value: d, label: i === 0 ? 'Now' : i === 1 ? 'Tomorrow' : formatShortDate(d) }))}
          />
          <TextField label="Your rate (₹ per km)" optional hint="Leave empty to use the market rate for your truck type" prefix="₹" keyboardType="number-pad" value={rate} onChangeText={(v) => { setRate(v.replace(/[^0-9]/g, '')); setSaved(false); }} />
          {error ? <Banner icon="alert-circle" tint="red" failed title="Couldn't save" message={error} /> : null}
          {saved ? <Banner icon="check-circle" tint="green" title="Saved" /> : null}
          <Button title="Save availability" loading={saving} onPress={save} />
        </Card>
      )}

      <SectionHeader title="Preferred routes" />
      <AppText variant="small" color="textMuted">Loads on these routes are flagged for you and show up on your home screen. Up to 10.</AppText>
      {routes.loading ? (
        <CardSkeleton lines={1} />
      ) : routes.error ? (
        <ErrorState message={routes.error} onRetry={routes.refetch} />
      ) : routes.data?.length ? (
        <Card padded={false}>
          {routes.data.map((r, i) => (
            <ListRow
              key={r.id}
              icon="repeat"
              tint="sky"
              title={`${r.fromCity} → ${r.toCity}`}
              subtitle={`${r.fromState} to ${r.toState}`}
              last={i === routes.data!.length - 1}
              right={<Button title="Remove" size="sm" variant="ghost" fullWidth={false} onPress={async () => { await api.me.removeRoute(r.id); await routes.refetch(); }} />}
            />
          ))}
        </Card>
      ) : null}
      <AddRoute onAdded={routes.refetch} />
    </Screen>
  );
}

function AddRoute({ onAdded }: { onAdded: () => Promise<void> }) {
  const [a, setA] = useState({ city: '', state: '' });
  const [b, setB] = useState({ city: '', state: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const add = async () => {
    setError(undefined);
    const body = { fromCity: a.city, fromState: a.state, toCity: b.city, toState: b.state };
    const parsed = preferredRouteSchema.safeParse(body);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setBusy(true);
    try {
      await api.me.addRoute(parsed.data);
      setA({ city: '', state: '' });
      setB({ city: '', state: '' });
      await onAdded();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={{ gap: space.md }}>
      <View style={{ gap: space.md }}>
        <CityField label="From" city={a.city} state={a.state} onChange={(v) => { setA(v); setErrors({}); }} error={errors.fromCity} />
        <CityField label="To" city={b.city} state={b.state} onChange={(v) => { setB(v); setErrors({}); }} error={errors.toCity} />
      </View>
      {error ? <Banner icon="alert-circle" tint="red" failed title={error} /> : null}
      <Button title="Add route" variant="secondary" iconLeft="plus" loading={busy} onPress={add} />
    </Card>
  );
}
