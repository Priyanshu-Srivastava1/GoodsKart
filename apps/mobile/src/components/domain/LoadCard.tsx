import { formatINR, formatShortDate, loadStatusLabel, quoteStatusLabel, truckTypeLabel, type Load, type LoadForDriver, type LoadStatus } from '@goodskart/shared-types';
import { StyleSheet, View } from 'react-native';
import { space, type Tint } from '@/theme';
import { AppText, Badge, Card, Divider, Icon } from '../ui';
import { RouteLine } from './RouteLine';

export const loadStatusTint: Record<LoadStatus, Tint> = { OPEN: 'blue', BOOKED: 'green', CANCELLED: 'red', EXPIRED: 'amber' };

const isDriverLoad = (l: Load | LoadForDriver): l is LoadForDriver => 'saved' in l;

/** A posted load: route, goods, truck requirement, date and the freight offer. */
export function LoadCard({ load, onPress, perspective = 'driver' }: { load: Load | LoadForDriver; onPress?: () => void; perspective?: 'driver' | 'supplier' }) {
  const d = isDriverLoad(load) ? load : null;
  const vehicle = load.truckType ? truckTypeLabel[load.truckType] : `Any truck ≥ ${load.minCapacityTonnes} t`;
  return (
    <Card onPress={onPress} tone={d?.invite?.status === 'PENDING' ? 'highlight' : 'default'} style={{ gap: space.md }}>
      <View style={styles.top}>
        <AppText variant="caption" color="textSubtle">{load.code}</AppText>
        <View style={styles.badges}>
          {d?.invite?.status === 'PENDING' ? <Badge label="Requested you" tint="violet" /> : null}
          {d?.onPreferredRoute ? <Badge label="Your route" tint="sky" /> : null}
          {d?.myQuote ? <Badge label={quoteStatusLabel[d.myQuote.status]} tint={d.myQuote.status === 'ACCEPTED' ? 'green' : d.myQuote.status === 'PENDING' ? 'amber' : 'red'} dot /> : null}
          {perspective === 'supplier' || load.status !== 'OPEN' ? <Badge label={loadStatusLabel[load.status]} tint={loadStatusTint[load.status]} dot /> : null}
          {d?.saved ? <Icon name="bookmark" size={16} color="primary" /> : null}
        </View>
      </View>
      <RouteLine pickup={load.pickup} drop={load.drop} />
      <Divider />
      <View style={styles.bottom}>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="smallStrong" numberOfLines={1}>{`${load.goodsCategory} · ${load.weightTonnes} t`}</AppText>
          <AppText variant="caption" color="textMuted" numberOfLines={1}>
            {`${vehicle} · ${load.distanceKm} km${d?.distanceFromYouKm != null ? ` · ${d.distanceFromYouKm} km from you` : ''}`}
          </AppText>
          <AppText variant="caption" color="textMuted" numberOfLines={1}>
            {perspective === 'driver'
              ? `${load.supplier.businessName}${load.supplier.verified ? ' ✓' : ''}`
              : load.quoteCount > 0
                ? `${load.quoteCount} offer${load.quoteCount > 1 ? 's' : ''} waiting`
                : load.status === 'OPEN'
                  ? 'No offers yet'
                  : ''}
          </AppText>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <AppText variant="h3">{formatINR(load.offer)}</AppText>
          <AppText variant="caption" color="textMuted">{`Pickup ${formatShortDate(load.pickupDate)}`}</AppText>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  badges: { flexDirection: 'row', alignItems: 'center', gap: space.xs, flexShrink: 1, flexWrap: 'wrap', justifyContent: 'flex-end' },
  bottom: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
