import { formatINR, type Load, type LoadQuote } from '@goodskart/shared-types';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { TruckPhoto } from '@/components/domain';
import { AppText, Card, Divider, Icon, RouteStack, StatusPill, type IconName } from '@/components/ui';
import { useI18n } from '@/i18n';
import { categoryText, shortDate, tonnes, truckLabel } from '@/i18n/labels';
import { colors, space } from '@/theme';

function Row({ label, value, icon }: { label: string; value: string; icon: IconName }) {
  return (
    <View style={styles.row}>
      <View style={styles.icon}><Icon name={icon} size={16} color="textMuted" /></View>
      <View style={{ flex: 1, gap: 1 }}>
        <AppText variant="caption" color="textMuted">{label}</AppText>
        <AppText variant="bodyStrong">{value}</AppText>
      </View>
    </View>
  );
}

/** Everything about a load in plain words: where, what, which truck, notes, price. */
export function LoadDetails({ load }: { load: Load }) {
  const { t, lang } = useI18n();
  const l = load;
  return (
    <>
      <Card style={{ gap: space.md }}>
        <RouteStack
          from={l.pickup.city}
          to={l.drop.city}
          fromSub={`${l.pickup.address}${l.pickup.pincode ? `, ${l.pickup.pincode}` : ''}`}
          toSub={`${l.drop.address}${l.drop.pincode ? `, ${l.drop.pincode}` : ''}`}
        />
        <Divider />
        <Row icon="calendar" label={t('pickupDate')} value={shortDate(lang, l.pickupDate)} />
        <Row icon="navigation" label={t('distance')} value={t('km', { n: l.distanceKm })} />
      </Card>
      <Card style={{ gap: space.md }}>
        <Row icon="package" label={t('goods')} value={`${categoryText(t, l.goodsCategory)}${l.goodsDescription ? ` · ${l.goodsDescription}` : ''}`} />
        <Row icon="box" label={t('weight')} value={tonnes(t, l.weightTonnes)} />
        {l.dimensions ? <Row icon="maximize" label={t('size')} value={`${l.dimensions.lengthFt} × ${l.dimensions.widthFt} × ${l.dimensions.heightFt} ft`} /> : null}
        <Row icon="truck" label={t('truckNeeded')} value={`${truckLabel(t, l.truckType)} · ${tonnes(t, l.minCapacityTonnes)}+`} />
        {l.loadingInstructions ? <Row icon="arrow-up-circle" label={t('loadingNote')} value={l.loadingInstructions} /> : null}
        {l.unloadingInstructions ? <Row icon="arrow-down-circle" label={t('unloadingNote')} value={l.unloadingInstructions} /> : null}
      </Card>
    </>
  );
}

/** A driver's offer as the supplier sees it. */
export function QuoteRow({ quote, right, badges = [] }: { quote: LoadQuote; right?: ReactNode; /** Comparison tags worked out from the real offers (Lowest price, Top rated). */ badges?: string[] }) {
  const { t } = useI18n();
  const q = quote;
  return (
    <Card style={{ gap: space.md }} tone={badges.length ? 'highlight' : 'default'}>
      {badges.length ? (
        <View style={{ flexDirection: 'row', gap: space.xs, flexWrap: 'wrap' }}>
          {badges.map((b) => <StatusPill key={b} label={b} tint="blue" />)}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
        <TruckPhoto url={q.vehicle.photoUrl} size={64} />
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodyStrong">{q.driver.name}</AppText>
          <AppText variant="small" color="textMuted">{`★ ${q.driver.rating ? q.driver.rating.toFixed(1) : t('newDriver')} · ${t('trips', { n: q.driver.completedTrips })}`}</AppText>
          <AppText variant="small" color="textMuted">{`${q.vehicle.registrationNumber} · ${truckLabel(t, q.vehicle.truckType)}`}</AppText>
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <StatusPill label={q.kind === 'ACCEPT_OFFER' ? t('acceptsYourPrice') : t('theirPrice')} tint={q.kind === 'ACCEPT_OFFER' ? 'green' : 'amber'} />
        <AppText variant="h2">{formatINR(q.amount)}</AppText>
      </View>
      {q.message ? <AppText variant="body">{`“${q.message}”`}</AppText> : null}
      {right}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  icon: { width: 34, height: 34, borderRadius: 11, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
});
