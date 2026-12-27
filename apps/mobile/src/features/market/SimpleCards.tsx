import { formatINR, isFareDue, type Booking, type BookingStatus, type Load, type LoadForDriver, type LoadStatus } from '@goodskart/shared-types';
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
  const invited = d?.invite?.status === 'PENDING';
  const place = (p: { city: string; state?: string | null }) => (p.state ? `${p.city}, ${p.state}` : p.city);
  return (
    <Card onPress={onPress} tone={invited ? 'highlight' : 'default'} style={styles.load}>
      <View style={styles.loadTop}>
        <View style={styles.tags}>
          {invited ? <StatusPill label={t('requestedYou')} tint="violet" /> : null}
          {tag ? <StatusPill label={tag} tint={tagTint} /> : null}
        </View>
        <View style={styles.kmBadge}>
          <Icon name="navigation" size={12} color="primary" />
          <AppText variant="caption" color="primary" style={{ fontWeight: '700' }} numberOfLines={1}>
            {d?.distanceFromYouKm != null ? t('fromYou', { n: d.distanceFromYouKm }) : t('km', { n: load.distanceKm })}
          </AppText>
        </View>
      </View>
      <View style={styles.route}>
        <View style={styles.rail}>
          <View style={[styles.railDot, { borderColor: colors.success }]} />
          <View style={styles.railLine} />
          <View style={[styles.railDot, styles.railDrop]} />
        </View>
        <View style={{ flex: 1, gap: space.md, minWidth: 0 }}>
          <View style={styles.routeRow}>
            <AppText variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>{place(load.pickup)}</AppText>
            <AppText variant="caption" color="textMuted">{t('pickup')}</AppText>
          </View>
          <View style={styles.routeRow}>
            <AppText variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>{place(load.drop)}</AppText>
            <AppText variant="caption" color="textMuted" numberOfLines={1}>{`${t('km', { n: load.distanceKm })} · ${t('destination')}`}</AppText>
          </View>
        </View>
      </View>
      <View style={styles.factGrid}>
        <Fact icon="package" text={categoryText(t, load.goodsCategory)} />
        <Fact icon="truck" text={load.truckType ? `${truckLabel(t, load.truckType)} · ${tonnes(t, load.weightTonnes)}` : tonnes(t, load.weightTonnes)} />
        <Fact icon="calendar" text={shortDate(lang, load.pickupDate)} />
      </View>
      {onOffer ? (
        <>
          <View style={styles.payRow}>
            <AppText variant="small" color="textMuted">{t('expectedPayment')}</AppText>
            <AppText variant="h2" numberOfLines={1}>{formatINR(load.offer)}</AppText>
          </View>
          <View style={styles.btnRow}>
            {/* One clear button; tapping the card opens the details. */}
            <View style={{ flex: 1 }}><Button title={t('sendOfferShort')} size="lg" iconLeft="send" onPress={onOffer} /></View>
          </View>
        </>
      ) : (
        <View style={styles.payRow}>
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

/** Icon and text in a grid cell (goods, truck, date). */
function Fact({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={styles.factCell}>
      <Icon name={icon} size={15} color="primary" />
      <AppText variant="small" color="textMuted" numberOfLines={1} style={{ flex: 1 }}>{text}</AppText>
    </View>
  );
}

/** Small grey fact chip: icon + text (goods, weight, date). */
function FactChip({ icon, text }: { icon: IconName; text: string }) {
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
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flex: 1, minWidth: 0 }}>
          <StatusPill label={bookingStatusText(t, b.status)} tint={bookingTint[b.status]} />
          <AppText variant="caption" color="textSubtle" numberOfLines={1}>{`#${b.code}`}</AppText>
        </View>
        <AppText variant="h2" numberOfLines={1}>{formatINR(b.fare)}</AppText>
      </View>
      <View style={styles.route}>
        <View style={styles.rail}>
          <View style={[styles.railDot, { borderColor: colors.success }]} />
          <View style={styles.railLine} />
          <View style={[styles.railDot, styles.railDrop]} />
        </View>
        <View style={{ flex: 1, gap: space.md, minWidth: 0 }}>
          <View style={styles.routeRow}>
            <AppText variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>{b.pickup.state ? `${b.pickup.city}, ${b.pickup.state}` : b.pickup.city}</AppText>
            <AppText variant="caption" color="textMuted">{shortDate(lang, b.pickupAt)}</AppText>
          </View>
          <View style={styles.routeRow}>
            <AppText variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>{b.drop.state ? `${b.drop.city}, ${b.drop.state}` : b.drop.city}</AppText>
            <AppText variant="caption" color="textMuted">{t('destination')}</AppText>
          </View>
        </View>
      </View>
      <View style={styles.factGrid}>
        <Fact icon="package" text={categoryText(t, b.goodsType)} />
        <Fact icon="truck" text={`${truckLabel(t, b.truckType)} · ${tonnes(t, b.weightTonnes)}`} />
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
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <StatusPill label={bookingStatusText(t, booking.status)} tint={bookingTint[booking.status]} />
        {isFareDue(booking) ? <StatusPill label={t('fareDuePill')} tint="amber" /> : null}
      </View>
    </Card>
  );
}

/** An open/closed load as its supplier sees it in Bookings. */
export function SupplierLoadLine({ load, onPress }: { load: Load; onPress: () => void }) {
  const { t, lang } = useI18n();
  const offers = load.quoteCount === 1 ? t('oneOffer') : t('offersCount', { n: load.quoteCount });
  const place = (p: { city: string; state?: string | null }) => (p.state ? `${p.city}, ${p.state}` : p.city);
  return (
    <Card onPress={onPress} style={{ gap: space.md }}>
      <View style={styles.row}>
        <StatusPill label={loadStatusText(t, load.status)} tint={loadTint[load.status]} />
        <AppText variant="h3" numberOfLines={1} style={{ marginLeft: 'auto' }}>{formatINR(load.offer)}</AppText>
      </View>
      <View style={styles.route}>
        <View style={styles.rail}>
          <View style={[styles.railDot, { borderColor: colors.success }]} />
          <View style={styles.railLine} />
          <View style={[styles.railDot, styles.railDrop]} />
        </View>
        <View style={{ flex: 1, gap: space.md, minWidth: 0 }}>
          <View style={styles.routeRow}>
            <AppText variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>{place(load.pickup)}</AppText>
            <AppText variant="caption" color="textMuted">{shortDate(lang, load.pickupDate)}</AppText>
          </View>
          <View style={styles.routeRow}>
            <AppText variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>{place(load.drop)}</AppText>
            <AppText variant="caption" color="textMuted">{t('km', { n: load.distanceKm })}</AppText>
          </View>
        </View>
      </View>
      <View style={styles.factGrid}>
        <Fact icon="package" text={categoryText(t, load.goodsCategory)} />
        <Fact icon="truck" text={load.truckType ? `${truckLabel(t, load.truckType)} · ${tonnes(t, load.weightTonnes)}` : tonnes(t, load.weightTonnes)} />
      </View>
      {load.status === 'OPEN' ? (
        <View style={styles.row}>
          {load.quoteCount ? (
            <View style={styles.offerBadge}>
              <Icon name="message-circle" size={14} color="primary" />
              <AppText variant="smallStrong" color="primary">{offers}</AppText>
            </View>
          ) : (
            <AppText variant="small" color="textMuted" style={{ flex: 1 }}>{t('driversSawLoad')}</AppText>
          )}
          {load.quoteCount ? <Button title={t('seeOffers')} size="sm" fullWidth={false} iconRight="arrow-right" onPress={onPress} /> : null}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  offerBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.primarySoft },
  loadTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, minHeight: 26 },
  routeRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  factGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.sm, columnGap: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
  factCell: { flexDirection: 'row', alignItems: 'center', gap: 6, flexBasis: '45%', flexGrow: 1, minWidth: 0 },
  payRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  btnRow: { flexDirection: 'row', gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  load: { gap: space.md },
  tags: { flexDirection: 'row', gap: space.xs, flexWrap: 'wrap' },
  route: { flexDirection: 'row', gap: space.md, alignItems: 'stretch' },
  rail: { width: 14, alignItems: 'center', paddingVertical: 6 },
  railDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 3, backgroundColor: colors.surface },
  railDrop: { borderColor: colors.danger, borderRadius: 3 },
  railLine: { flex: 1, width: 1.5, marginVertical: 3, backgroundColor: colors.borderStrong },
  kmBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', backgroundColor: colors.primarySoft, paddingHorizontal: 9, paddingVertical: 5, borderRadius: radius.pill, maxWidth: 140 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 9, paddingVertical: 5, borderRadius: radius.sm, maxWidth: '100%' },
  lineCard: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
