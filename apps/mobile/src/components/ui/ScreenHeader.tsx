import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '@/theme';
import { AppText } from './AppText';
import { Icon } from './Icon';

export function BackButton({ onPress }: { onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress ?? (() => (router.canGoBack() ? router.back() : router.replace('/welcome')))}
      accessibilityRole="button"
      accessibilityLabel="Go back"
      hitSlop={8}
      style={styles.back}>
      <Icon name="arrow-left" size={20} />
    </Pressable>
  );
}

/** Eyebrow + large title + subtitle, the heading rhythm used across the app. */
export function PageTitle({ eyebrow, title, subtitle, right }: { eyebrow?: string; title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <View style={styles.titleRow}>
      <View style={{ flex: 1, gap: space.xs }}>
        {eyebrow ? <AppText variant="eyebrow" color="primary">{eyebrow}</AppText> : null}
        <AppText variant="h1">{title}</AppText>
        {subtitle ? <AppText variant="body" color="textMuted">{subtitle}</AppText> : null}
      </View>
      {right}
    </View>
  );
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.section}>
      <AppText variant="h3" style={{ flex: 1 }}>{title}</AppText>
      {action ? (
        <Pressable onPress={onAction} hitSlop={8}>
          <View style={styles.action}>
            <AppText variant="smallStrong" color="primary">{action}</AppText>
            <Icon name="chevron-right" size={16} color="primary" />
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  section: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm, marginTop: space.sm },
  action: { flexDirection: 'row', alignItems: 'center', gap: 2 },
});

/** Top row: optional back button on the left, optional content (e.g. the language switch) on the right. */
export function TopRow({ back, onBack, right }: { back?: boolean; onBack?: () => void; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
      {back ? <BackButton onPress={onBack} /> : <View />}
      {right}
    </View>
  );
}
