import { estimateFreight, findCity, formatINR, roadDistanceKm, suggestTruckType, TRUCK_CAPACITY_TONNES, truckFits, type TruckType } from '@goodskart/shared-types';
import { addDaysISO, fieldErrors, postLoadSchema, todayIST } from '@goodskart/validation';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { FilterChips, PhotoStrip } from '@/components/domain';
import { AppText, Banner, Button, Card, ChoiceRow, KeyValue, PageTitle, RouteStack, Screen, StepBar, TextField, TopRow } from '@/components/ui';
import { useI18n } from '@/i18n';
import { categoryText, dayLabel, etaText, shortDate, tonnes, truckLabel } from '@/i18n/labels';
import { api } from '@/lib/api';
import { GOODS_CATEGORIES, TRUCK_OPTIONS } from '@/lib/constants';
import { pickImages, type PickedImage } from '@/lib/pick-image';
import { errorMessage, useApi } from '@/lib/use-api';
import { space } from '@/theme';
import { PaymentInfoCard } from '../payments/PaymentInfoCard';
import { WhereOnMap } from './WhereOnMap';

const EMPTY = {
  pickupAddress: '', pickupCity: '', pickupState: '', pickupPincode: '', pickupLat: undefined as number | undefined, pickupLng: undefined as number | undefined,
  dropAddress: '', dropCity: '', dropState: '', dropPincode: '', dropLat: undefined as number | undefined, dropLng: undefined as number | undefined,
  pickupDate: addDaysISO(todayIST(), 1),
  goodsCategory: '', goodsDescription: '', weightTonnes: '',
  lengthFt: '', widthFt: '', heightFt: '',
  truckType: '' as TruckType | '', minCapacityTonnes: '',
  loadingInstructions: '', unloadingInstructions: '',
  offerRupees: '',
};
type Form = typeof EMPTY;
type Field = keyof Form;

/** Which form fields each step owns, so a step only shows (and checks) its own errors. */
const STEP_FIELDS: Field[][] = [
  ['pickupAddress', 'pickupCity', 'pickupState', 'pickupPincode', 'dropAddress', 'dropCity', 'dropState', 'dropPincode'],
  ['goodsCategory', 'goodsDescription', 'weightTonnes', 'lengthFt', 'widthFt', 'heightFt', 'loadingInstructions', 'unloadingInstructions'],
  ['pickupDate', 'truckType', 'minCapacityTonnes'],
  ['offerRupees'],
];
const TOTAL = 4;

/**
 * Post Goods / Book a Truck in four short steps: Where → What → When & truck → Check and confirm.
 * "Book a Truck" (mode=book) posts the same load, then lets the supplier ask nearby trucks directly.
 */
export function PostGoodsWizard({ inTab = false }: { inTab?: boolean }) {
  const { t, lang } = useI18n();
  const params = useLocalSearchParams<{ mode?: string }>();
  const book = params.mode === 'book';
  const addresses = useApi(() => api.me.addresses());
  const [step, setStep] = useState(1);
  const [f, setF] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [photos, setPhotos] = useState<(PickedImage & { id: string })[]>([]);
  const [more, setMore] = useState(false);
  const [customDate, setCustomDate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string>();
  /** Road route from the map step (Google, or a labelled estimate). */
  const [routeInfo, setRouteInfo] = useState<{ distanceKm: number; durationMinutes: number; source: import('@goodskart/shared-types').RouteSource } | null>(null);

  const set = <K extends Field>(k: K, v: Form[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    setErrors((e) => ({ ...e, [k]: '' }));
  };
  // Same shared formula and city table the server uses for its estimate.
  const p = f.pickupLat != null && f.pickupLng != null ? { lat: f.pickupLat, lng: f.pickupLng } : findCity(f.pickupCity, f.pickupState);
  const d = f.dropLat != null && f.dropLng != null ? { lat: f.dropLat, lng: f.dropLng } : findCity(f.dropCity, f.dropState);
  const km = routeInfo?.distanceKm ?? (p && d ? roadDistanceKm(p, d) : null);
  const weight = Number(f.weightTonnes) || 0;
  const estType: TruckType | null = f.truckType || (weight ? suggestTruckType(weight) : null);
  const estimate = km != null && estType ? estimateFreight(estType, km) : null;

  const today = todayIST();
  const tomorrow = addDaysISO(today, 1);
  const dates = Array.from({ length: 5 }, (_, i) => addDaysISO(today, i));

  /** Validate the whole form, but only block on (and show) errors that belong to steps up to `upTo`. */
  const check = (upTo: number) => {
    const parsed = postLoadSchema.safeParse(f);
    if (parsed.success) return true;
    const all = fieldErrors(parsed.error);
    const mine = STEP_FIELDS.slice(0, upTo).flat();
    const shown = Object.fromEntries(Object.entries(all).filter(([k]) => mine.includes(k as Field)));
    setErrors(shown);
    const firstBad = STEP_FIELDS.findIndex((fs) => fs.some((k) => shown[k]));
    if (firstBad >= 0 && firstBad + 1 < step) setStep(firstBad + 1);
    return Object.keys(shown).length === 0;
  };

  const next = () => {
    setServerError(undefined);
    if (check(step)) setStep(step + 1);
  };

  const submit = async () => {
    setServerError(undefined);
    if (!check(TOTAL)) return;
    setSaving(true);
    try {
      const load = await api.loads.post(f);
      let failed = 0;
      for (const ph of photos) {
        try {
          await api.loads.addPhoto(load.id, ph.file);
        } catch {
          failed++;
        }
      }
      const q = `?posted=1${failed ? '&photoError=1' : ''}`;
      setF(EMPTY);
      setPhotos([]);
      setStep(1);
      if (book) router.replace(`/market/choose-truck/${load.id}${q}`);
      else router.push(`/market/my-load/${load.id}${q}`);
    } catch (e) {
      setServerError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const titles = [t('whereFromTo'), t('whatSending'), t('whenWhichTruck'), t('checkConfirm')];
  const footer =
    step < TOTAL ? (
      <Button title={t('next')} iconRight="arrow-right" onPress={next} />
    ) : (
      <Button title={book ? t('confirmBook') : t('confirmPost')} iconRight="check" loading={saving} onPress={submit} />
    );

  if (step === 1) {
    return (
      <WhereOnMap
        value={f}
        onChange={(patch) => {
          setF((x) => ({ ...x, ...patch }));
          setErrors((e) => ({ ...e, ...Object.fromEntries(Object.keys(patch).map((k) => [k, ''])) }));
          if ('pickupLat' in patch || 'dropLat' in patch) setRouteInfo(null);
        }}
        onNext={(r) => {
          setRouteInfo(r);
          next();
        }}
        addresses={addresses.data ?? []}
        title={book ? t('bookATruck') : t('postGoods')}
        canGoBack={!inTab}
        errors={errors}
      />
    );
  }

  return (
    // A new key per step: each step opens at the top, not where the last one was scrolled to.
    <Screen key={step} footer={footer}>
      <TopRow back={step > 1 || !inTab} onBack={step > 1 ? () => setStep(step - 1) : undefined} />
      <StepBar step={step} total={TOTAL} label={t('stepOf', { a: step, b: TOTAL })} />
      <PageTitle eyebrow={book ? t('bookATruck') : t('postGoods')} title={titles[step - 1]!} />

      {step === 2 ? (
        <>
          <View style={{ gap: space.sm }}>
            {GOODS_CATEGORIES.map((c) => (
              <ChoiceRow key={c.value} icon={c.icon} title={categoryText(t, c.value)} selected={f.goodsCategory === c.value} onPress={() => set('goodsCategory', c.value)} />
            ))}
            {errors.goodsCategory ? <AppText variant="small" color="danger">{errors.goodsCategory}</AppText> : null}
          </View>
          <TextField label={t('weightTon')} keyboardType="decimal-pad" placeholder="8" value={f.weightTonnes} onChangeText={(v) => set('weightTonnes', v)} error={errors.weightTonnes} />
          <TextField label={t('whatExactly')} placeholder="400 cartons" value={f.goodsDescription} onChangeText={(v) => set('goodsDescription', v)} error={errors.goodsDescription} />
          <AppText variant="smallStrong">{t('addPhotos')}</AppText>
          <PhotoStrip
            photos={photos}
            onRemove={(id) => setPhotos((xs) => xs.filter((x) => x.id !== id))}
            onAdd={photos.length < 6 ? async () => {
              const picked = await pickImages(true);
              setPhotos((xs) => [...xs, ...picked.map((x, i) => ({ ...x, id: `${Date.now()}-${i}` }))].slice(0, 6));
            } : undefined}
          />
          <Pressable onPress={() => setMore(!more)} accessibilityRole="button" hitSlop={8}>
            <AppText variant="bodyStrong" color="primary">{`${more ? '−' : '+'} ${t('moreDetails')}`}</AppText>
          </Pressable>
          {more || errors.lengthFt || errors.widthFt || errors.heightFt ? (
            <Card style={{ gap: space.md }}>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <View style={{ flex: 1 }}><TextField label={t('lengthFt')} keyboardType="decimal-pad" value={f.lengthFt} onChangeText={(v) => set('lengthFt', v)} /></View>
                <View style={{ flex: 1 }}><TextField label={t('widthFt')} keyboardType="decimal-pad" value={f.widthFt} onChangeText={(v) => set('widthFt', v)} /></View>
                <View style={{ flex: 1 }}><TextField label={t('heightFt')} keyboardType="decimal-pad" value={f.heightFt} onChangeText={(v) => set('heightFt', v)} /></View>
              </View>
              {errors.lengthFt || errors.widthFt || errors.heightFt ? <AppText variant="small" color="danger">{errors.lengthFt || errors.widthFt || errors.heightFt}</AppText> : null}
              <TextField label={t('loadingNote')} optional multiline value={f.loadingInstructions} onChangeText={(v) => set('loadingInstructions', v)} error={errors.loadingInstructions} />
              <TextField label={t('unloadingNote')} optional multiline value={f.unloadingInstructions} onChangeText={(v) => set('unloadingInstructions', v)} error={errors.unloadingInstructions} />
            </Card>
          ) : null}
        </>
      ) : null}

      {step === 3 ? (
        <>
          <AppText variant="h3">{t('pickupDay')}</AppText>
          <FilterChips<string>
            required
            value={customDate ? '__other' : f.pickupDate}
            onChange={(v) => {
              if (!v) return;
              if (v === '__other') {
                setCustomDate(true);
                set('pickupDate', '');
              } else {
                setCustomDate(false);
                set('pickupDate', v);
              }
            }}
            options={[...dates.map((x) => ({ value: x, label: dayLabel(t, lang, x, today, tomorrow) })), { value: '__other', label: t('otherDate'), icon: 'calendar' as const }]}
          />
          {customDate ? (
            <TextField label={t('dateFormat')} placeholder={addDaysISO(today, 10)} value={f.pickupDate} onChangeText={(v) => set('pickupDate', v)} error={errors.pickupDate} />
          ) : errors.pickupDate ? (
            <AppText variant="small" color="danger">{errors.pickupDate}</AppText>
          ) : null}
          <AppText variant="h3">{t('truckNeeded')}</AppText>
          {errors.truckType ? <AppText variant="small" color="danger">{t('truckTooSmall')}</AppText> : null}
          <View style={{ gap: space.sm }}>
            <ChoiceRow icon="shuffle" title={t('anyTruck')} subtitle={!f.truckType && TRUCK_OPTIONS.some((o) => o.value === estType) ? truckLabel(t, estType) : undefined} selected={!f.truckType} onPress={() => set('truckType', '')} />
            {TRUCK_OPTIONS.map((o) => {
              const fits = truckFits(o.value, weight);
              const size = tonnes(t, TRUCK_CAPACITY_TONNES[o.value]);
              return (
                <ChoiceRow key={o.value} icon={o.icon} title={truckLabel(t, o.value)} subtitle={fits ? size : `${size} · ${t('tooSmallFor', { w: tonnes(t, weight) })}`} disabled={!fits} selected={f.truckType === o.value} onPress={() => set('truckType', o.value)} />
              );
            })}
          </View>
        </>
      ) : null}

      {step === 4 ? (
        <>
          <Card style={{ gap: space.md }}>
            <RouteStack from={f.pickupCity} to={f.dropCity} fromSub={f.pickupAddress} toSub={f.dropAddress} />
            <KeyValue label={t('pickupDate')} value={shortDate(lang, f.pickupDate)} />
            <KeyValue label={t('goods')} value={`${categoryText(t, f.goodsCategory)} · ${tonnes(t, weight)}`} />
            <KeyValue label={t('truckNeeded')} value={truckLabel(t, f.truckType || null)} />
            {km != null ? <KeyValue label={t('distance')} value={routeInfo ? `${t('km', { n: km })} · ${etaText(t, routeInfo.durationMinutes)}${routeInfo.source === 'estimate' ? ` (${t('roughShort')})` : ''}` : t('km', { n: km })} /> : null}
            {photos.length ? <KeyValue label={t('photos')} value={String(photos.length)} /> : null}
          </Card>
          <TextField label={t('yourPriceOffer')} prefix="₹" keyboardType="number-pad" placeholder={estimate ? String(estimate / 100) : '25000'} value={f.offerRupees} onChangeText={(v) => set('offerRupees', v.replace(/[^0-9]/g, ''))} error={errors.offerRupees} />
          {estimate ? (
            <Card tone="highlight" style={{ gap: space.sm }}>
              <AppText variant="small" color="textMuted">{t('priceHint', { km: km ?? 0, amount: formatINR(estimate) })}</AppText>
              <Button title={t('usePrice', { amount: formatINR(estimate) })} size="sm" variant="outline" onPress={() => set('offerRupees', String(estimate / 100))} />
            </Card>
          ) : null}
        </>
      ) : null}

      {step === 4 ? <PaymentInfoCard /> : null}
      {serverError ? <Banner icon="alert-circle" tint="red" title={serverError} /> : null}
      {Object.values(errors).some(Boolean) ? <Banner icon="alert-circle" tint="red" title={t('checkFields')} /> : null}
    </Screen>
  );
}
