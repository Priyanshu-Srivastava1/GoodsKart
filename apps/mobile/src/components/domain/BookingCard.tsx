import { bookingStatusLabel, formatINR, truckTypeLabel, type Booking, type BookingStatus } from '@goodskart/shared-types';
import { StyleSheet, View } from 'react-native';
import { space, type Tint } from '@/theme';
import { AppText, Badge, Card, Divider } from '../ui';
import { RouteLine } from './RouteLine';

export const statusTint: Record<BookingStatus, Tint> = {
  REQUESTED: 'amber',
  ACCEPTED: 'blue',
  IN_TRANSIT: 'violet',
  DELIVERED: 'green',
  CANCELLED: 'red',
};

export function BookingCard({ booking, highlight, onPress }: { booking: Booking; highlight?: boolean; onPress?: () => void }) {
  const pickup = new Date(booking.pickupAt);
  return (
    <Card tone={highlight ? 'highlight' : 'default'} onPress={onPress} style={{ gap: space.md }}>
      <View style={styles.top}>
        <AppText variant="caption" color="textSubtle">{booking.code}</AppText>
        <Badge label={bookingStatusLabel[booking.status]} tint={statusTint[booking.status]} dot />
      </View>
      <RouteLine pickup={booking.pickup} drop={booking.drop} />
      <Divider />
      <View style={styles.bottom}>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="smallStrong" numberOfLines={1}>{booking.goodsType}</AppText>
          <AppText variant="caption" color="textMuted" numberOfLines={1}>
            {`${booking.weightTonnes} T · ${truckTypeLabel[booking.truckType]} · ${booking.distanceKm} km`}
          </AppText>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <AppText variant="h3">{formatINR(booking.fare)}</AppText>
          <AppText variant="caption" color="textMuted">
            {pickup.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
          </AppText>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  bottom: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
