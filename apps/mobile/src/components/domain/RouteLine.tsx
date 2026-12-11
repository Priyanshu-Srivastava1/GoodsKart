import type { Place } from '@goodskart/shared-types';
import { StyleSheet, View } from 'react-native';
import { colors, space } from '@/theme';
import { AppText } from '../ui';

/** Pickup ● - - - → ● Drop, as on the reference load cards. */
export function RouteLine({ pickup, drop, inverse }: { pickup: Place; drop: Place; inverse?: boolean }) {
  const main = inverse ? 'textInverse' : 'text';
  const sub = inverse ? 'textSubtle' : 'textMuted';
  return (
    <View style={styles.row}>
      <View style={{ flexShrink: 1 }}>
        <AppText variant="bodyStrong" color={main} numberOfLines={1}>{pickup.city}</AppText>
        <AppText variant="caption" color={sub}>Pickup</AppText>
      </View>
      <View style={styles.track}>
        <View style={[styles.dot, { backgroundColor: colors.success }]} />
        <View style={[styles.dash, inverse && { borderColor: colors.navySoft }]} />
        <View style={[styles.dot, { backgroundColor: colors.primary }]} />
      </View>
      <View style={{ flexShrink: 1, alignItems: 'flex-end' }}>
        <AppText variant="bodyStrong" color={main} numberOfLines={1}>{drop.city}</AppText>
        <AppText variant="caption" color={sub}>Drop</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  track: { flex: 1, flexDirection: 'row', alignItems: 'center', minWidth: 40 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dash: { flex: 1, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: colors.borderStrong, marginHorizontal: 4 },
});
