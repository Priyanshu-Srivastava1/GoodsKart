import type { AppNotification, NotificationType } from '@goodskart/shared-types';
import { StyleSheet, View } from 'react-native';
import { colors, radius, space, type Tint } from '@/theme';
import { AppText, IconTile, type IconName } from '../ui';

const meta: Record<NotificationType, { icon: IconName; tint: Tint }> = {
  BOOKING: { icon: 'package', tint: 'blue' },
  PAYMENT: { icon: 'credit-card', tint: 'green' },
  KYC: { icon: 'shield', tint: 'violet' },
  SYSTEM: { icon: 'bell', tint: 'sky' },
};

export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'Just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function NotificationItem({ item }: { item: AppNotification }) {
  const m = meta[item.type];
  return (
    <View style={[styles.row, !item.read && styles.unread]}>
      <IconTile name={m.icon} tint={m.tint} size={42} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={styles.titleRow}>
          <AppText variant="bodyStrong" style={{ flex: 1 }} numberOfLines={2}>{item.title}</AppText>
          <AppText variant="caption" color="textSubtle">{timeAgo(item.createdAt)}</AppText>
        </View>
        <AppText variant="small" color="textMuted">{item.body}</AppText>
      </View>
      {!item.read ? <View style={styles.dot} accessibilityLabel="Unread" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'flex-start',
  },
  unread: { borderColor: '#C9D7FF', backgroundColor: '#FAFBFF' },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary, marginTop: 6 },
});
