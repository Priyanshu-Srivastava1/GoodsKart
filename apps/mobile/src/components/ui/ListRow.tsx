import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, space, type Tint } from '@/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { IconTile } from './IconTile';

export function ListRow({
  icon,
  tint = 'blue',
  title,
  subtitle,
  right,
  onPress,
  last,
}: {
  icon: IconName;
  tint?: Tint;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress?: () => void;
  last?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.row, !last && styles.divider, pressed && { backgroundColor: colors.canvas }]}>
      <IconTile name={icon} tint={tint} size={38} />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyStrong">{title}</AppText>
        {subtitle ? <AppText variant="small" color="textMuted">{subtitle}</AppText> : null}
      </View>
      {right ?? (onPress ? <Icon name="chevron-right" size={18} color="textSubtle" /> : null)}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.lg },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
});
