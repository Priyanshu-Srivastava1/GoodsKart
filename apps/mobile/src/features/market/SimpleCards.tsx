import { formatINR, type Booking, type BookingStatus, type Load, type LoadForDriver, type LoadStatus } from '@goodskart/shared-types';
import { StyleSheet, View } from 'react-native';
import { AppText, Button, Card, RouteStack, StatusPill } from '@/components/ui';
import { useI18n } from '@/i18n';
import { bookingStatusText, categoryText, loadStatusText, shortDate, tonnes, truckLabel } from '@/i18n/labels';
import { space, type Tint } from '@/theme';

export const bookingTint: Record<BookingStatus, Tint> = { REQUESTED: 'amber', ACCEPTED: 'green', IN_TRANSIT: 'blue', DELIVERED: 'green', CANCELLED: 'red' };
export const loadTint: Record<LoadStatus, Tint> = { OPEN: 'amber', BOOKED: 'green', CANCELLED: 'red', EXPIRED: 'navy' };

/** A load in a list: route and price large, one line of details, one button. */
export function SimpleLoadCard({ load, onPress, tag, tagTint = 'green', action }: { load: Load | LoadForDriver; onPress: () => void; tag?: string; tagTint?: Tint; action?: string }) {
  const { t, lang } = useI18n();
  const d = 'saved' in load ? load : null;
  return (
    <Card onPress={onPress} style={{ gap: space.sm }}>
      <View style={styles.row}>
        <AppText variant="h3" style={{ flex: 1 }} numberOfLines={1}>{`${load.pickup.city} → ${load.drop.city}`}</AppText>
        <AppText variant="h2">{formatINR(load.offer)}</AppText>
      </View>
      <AppText variant="small" color="textMuted" numberOfLines={1}>
        {`${categoryText(t, load.goodsCategory)} · ${tonnes(t, load.weightTonnes)} · ${shortDate(lang, load.pickupDate)}`}
      </AppText>
      <View style={styles.row}>
        <View style={{ flex: 1, flexDirection: 'row', gap: space.xs, flexWrap: 'wrap' }}>
          {tag ? <StatusPill label={tag} tint={tagTint} /> : null}
          {d?.invite?.status === 'PENDING' ? <StatusPill label={t('requestedYou')} tint="violet" /> : null}
          <StatusPill label={d?.distanceFromYouKm != null ? t('fromYou', { n: d.distanceFromYouKm }) : t('km', { n: load.distanceKm })} tint="navy" />
        </View>
        <Button title={action ?? t('view')} size="sm" fullWidth={false} onPress={onPress} />
      </View>
    </Card>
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
      <RouteStack from={b.pickup.city} to={b.drop.city} fromSub={shortDate(lang, b.pickupAt)} />
      <AppText variant="small" color="textMuted">
        {`${categoryText(t, b.goodsType)} · ${tonnes(t, b.weightTonnes)} · ${truckLabel(t, b.truckType)} · ${formatINR(b.fare)}`}
      </AppText>
      {children}
    </Card>
  );
}

/** One line in "Recent bookings". */
export function BookingLine({ booking, onPress }: { booking: Booking; onPress?: () => void }) {
  const { t, lang } = useI18n();
  return (
    <Card onPress={onPress} style={styles.lineCard}>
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
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  lineCard: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
