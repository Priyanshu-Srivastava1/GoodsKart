import { formatINR, type Booking, type BookingStatus, type Load, type LoadForDriver, type LoadStatus } from '@goodskart/shared-types';
import { StyleSheet, View } from 'react-native';
import { AppText, Button, Card, Icon, IconTile, RouteStack, StatusPill, type IconName } from '@/components/ui';
import { useI18n } from '@/i18n';
import { bookingStatusText, categoryText, loadStatusText, shortDate, tonnes, truckLabel } from '@/i18n/labels';
import { colors, radius, space, type Tint } from '@/theme';

export const bookingTint: Record<BookingStatus, Tint> = { REQUESTED: 'amber', ACCEPTED: 'green', IN_TRANSIT: 'blue', DELIVERED: 'green', CANCELLED: 'red' };
export const loadTint: Record<LoadStatus, Tint> = { OPEN: 'amber', BOOKED: 'green', CANCELLED: 'red', EXPIRED: 'navy' };

/** A load in a list: route and price large, one line of details, one button. */
export function SimpleLoadCard({ load, onPress, onOffer, tag, tagTint = 'green', action }: { load: Load | LoadForDriver; onPress: () => void; onOffer?: () => void; tag?: string; tagTint?: Tint; action?: string }) {
  const { t, lang } = useI18n();
  const d = 'saved' in load ? load : null;
  return (
    <Card onPress={onPress} tone={d?.invite?.status === 'PENDING' ? 'highlight' : 'default'} style={styles.load}>
      {tag || d?.invite?.status === 'PENDING' ? (
        <View style={styles.tags}>
          {d?.invite?.status === 'PENDING' ? <StatusPill label={t('requestedYou')} tint="violet" /> : null}
          {tag ? <StatusPill label={tag} tint={tagTint} /> : null}
        </View>
      ) : null}
      <View style={styles.route}>
        <View style={styles.rail}>
          <View style={[styles.railDot, { backgroundColor: colors.success }]} />
          <View style={styles.railLine} />
          <View style={[styles.railDot, styles.railDrop]} />
        </View>
        <View style={{ flex: 1, gap: space.md, minWidth: 0 }}>
          <View>
            <AppText variant="caption" color="textSubtle">{t('pickup')}</AppText>
            <AppText variant="h3" numberOfLines={1}>{load.pickup.city}</AppText>
            {load.pickup.state ? <AppText variant="caption" color="textMuted" numberOfLines={1}>{load.pickup.state}</AppText> : null}
          </View>
          <View>
            <AppText variant="caption" color="textSubtle">{t('drop')}</AppText>
            <AppText variant="h3" numberOfLines={1}>{load.drop.city}</AppText>
            {load.drop.state ? <AppText variant="caption" color="textMuted" numberOfLines={1}>{load.drop.state}</AppText> : null}
          </View>
        </View>
        <View style={styles.kmBadge}>
          <Icon name="navigation" size={12} color="primary" />
          <AppText variant="caption" color="primary" style={{ fontWeight: '700' }} numberOfLines={1}>
            {d?.distanceFromYouKm != null ? t('fromYou', { n: d.distanceFromYouKm }) : t('km', { n: load.distanceKm })}
          </AppText>
        </View>
      </View>
      <View style={styles.facts}>
        <Fact icon="package" text={categoryText(t, load.goodsCategory)} />
        {load.truckType ? <Fact icon="truck" text={truckLabel(t, load.truckType)} /> : null}
        <Fact icon="box" text={tonnes(t, load.weightTonnes)} />
        <Fact icon="calendar" text={shortDate(lang, load.pickupDate)} />
      </View>
      {onOffer ? (
        <>
          <View style={styles.payRow}>
            <AppText variant="small" color="textMuted">{t('expectedPayment')}</AppText>
            <AppText variant="h2" numberOfLines={1}>{formatINR(load.offer)}</AppText>
          </View>
          <View style={styles.btnRow}>
            <View style={{ flex: 1 }}><Button title={t('details')} size="md" variant="secondary" onPress={onPress} /></View>
            <View style={{ flex: 1 }}><Button title={t('sendOfferShort')} size="md" iconLeft="send" onPress={onOffer} /></View>
          </View>
        </>
      ) : (
        <View style={styles.foot}>
          <View style={{ flex: 1 }}>
            <AppText variant="caption" color="textMuted">{t('price')}</AppText>
            <AppText variant="h2" numberOfLines={1}>{formatINR(load.offer)}</AppText>
          </View>
          <Button title={action ?? t('view')} size="sm" fullWidth={false} iconRight="arrow-right" onPress={onPress} />
        </View>
      )}
    </Card>
  );
}

/** Small grey fact chip: icon + text (goods, weight, date). */
function Fact({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={styles.fact}>
      <Icon name={icon} size={13} color="textMuted" />
      <AppText variant="caption" color="text" numberOfLines={1}>{text}</AppText>
    </View>
  );
}

/** A booking: status, route, goods and price; actions passed in by the screen. */
export function BookingSummary({ booking, children, onPress }: { booking: Booking; children?: React.ReactNode; onPress?: () => void }) {
  const { t, lang } = useI18n();
  const b = booking;
  return (
    <Card onPress={onPress} style={{ gap: space.md }}>
      <View style={styles.row}>
        <StatusPill label={bookingStatusText(t, b.status)} tint={bookingTint[b.status]} />
        <AppText variant="caption" color="textSubtle">{b.code}</AppText>
      </View>
      <View style={styles.row}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <RouteStack from={b.pickup.city} to={b.drop.city} fromSub={shortDate(lang, b.pickupAt)} />
        </View>
        <View style={{ alignItems: 'flex-end', alignSelf: 'flex-start' }}>
          <AppText variant="caption" color="textMuted">{t('price')}</AppText>
          <AppText variant="h3">{formatINR(b.fare)}</AppText>
        </View>
      </View>
      <View style={styles.facts}>
        <Fact icon="package" text={categoryText(t, b.goodsType)} />
        <Fact icon="box" text={tonnes(t, b.weightTonnes)} />
        <Fact icon="truck" text={truckLabel(t, b.truckType)} />
      </View>
      {children}
    </Card>
  );
}

/** One line in "Recent bookings". */
export function BookingLine({ booking, onPress }: { booking: Booking; onPress?: () => void }) {
  const { t, lang } = useI18n();
  return (
    <Card onPress={onPress} style={styles.lineCard}>
      <IconTile name="truck" tint="blue" size={40} />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyStrong" numberOfLines={1}>{`${booking.pickup.city} → ${booking.drop.city}`}</AppText>
        <AppText variant="small" color="textMuted">{`${shortDate(lang, booking.pickupAt)} · ${formatINR(booking.fare)}`}</AppText>
      </View>
      <StatusPill label={bookingStatusText(t, booking.status)} tint={bookingTint[booking.status]} />
    </Card>
  );
}

/** An open/closed load as its supplier sees it in Bookings. */
export function SupplierLoadLine({ load, onPress }: { load: Load; onPress: () => void }) {
  const { t, lang } = useI18n();
  const offers = load.quoteCount === 1 ? t('oneOffer') : t('offersCount', { n: load.quoteCount });
  return (
    <Card onPress={onPress} style={{ gap: space.sm }}>
      <View style={styles.row}>
        <AppText variant="h3" style={{ flex: 1 }} numberOfLines={1}>{`${load.pickup.city} → ${load.drop.city}`}</AppText>
        <StatusPill label={loadStatusText(t, load.status)} tint={loadTint[load.status]} />
      </View>
      <AppText variant="small" color="textMuted">{`${categoryText(t, load.goodsCategory)} · ${tonnes(t, load.weightTonnes)} · ${shortDate(lang, load.pickupDate)}`}</AppText>
      {load.status === 'OPEN' ? (
        <View style={styles.row}>
          <AppText variant="smallStrong" color={load.quoteCount ? 'primary' : 'textMuted'} style={{ flex: 1 }}>{load.quoteCount ? offers : `⏳ ${t('driversSawLoad')}`}</AppText>
          {load.quoteCount ? <Button title={t('seeOffers')} size="sm" fullWidth={false} onPress={onPress} /> : null}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  payRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
  btnRow: { flexDirection: 'row', gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  load: { gap: space.md },
  tags: { flexDirection: 'row', gap: space.xs, flexWrap: 'wrap' },
  route: { flexDirection: 'row', gap: space.md, alignItems: 'stretch' },
  rail: { width: 14, alignItems: 'center', paddingVertical: 22 },
  railDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2.5, borderColor: '#fff', shadowColor: '#0C1B3D', shadowOpacity: 0.3, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  railDrop: { backgroundColor: colors.danger, borderRadius: 3 },
  railLine: { flex: 1, width: 2, marginVertical: 3, borderRadius: 1, backgroundColor: colors.borderStrong },
  kmBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', backgroundColor: colors.primarySoft, paddingHorizontal: 9, paddingVertical: 5, borderRadius: radius.pill, maxWidth: 140 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 9, paddingVertical: 5, borderRadius: radius.sm, maxWidth: '100%' },
  foot: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderTopWidth: 1, borderTopColor: '#EDF1F6', paddingTop: space.md },
  lineCard: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
