import { StyleSheet, View } from 'react-native';
import { space, type Tint } from '@/theme';
import { AppText } from './AppText';
import { Card } from './Card';
import { IconTile } from './IconTile';
import type { IconName } from './Icon';
import { Badge } from './Badge';

export interface StatCardProps {
  icon: IconName;
  tint?: Tint;
  value: string;
  label: string;
  badge?: string;
}

export function StatCard({ icon, tint = 'blue', value, label, badge }: StatCardProps) {
  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <IconTile name={icon} tint={tint} size={40} />
        {badge ? <Badge label={badge} tint="green" /> : null}
      </View>
      <AppText variant="stat" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
      <AppText variant="small" color="textMuted" numberOfLines={1}>
        {label}
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, gap: space.xs, minWidth: 0 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: space.md },
});
