import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, Icon } from '@/components/ui';
import { LangToggle, useT } from '@/i18n';
import { colors, radius, space } from '@/theme';

/** "Namaste 👋 / Name" with the language switch and alerts bell. */
export function HomeHeader({ name }: { name: string | null | undefined }) {
  const t = useT();
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <AppText variant="body" color="textMuted">{`${t('namaste')} 👋`}</AppText>
        <AppText variant="h1" numberOfLines={2}>{name ?? ''}</AppText>
      </View>
      <LangToggle />
      <Pressable onPress={() => router.push('/notifications')} style={styles.bell} accessibilityRole="button" accessibilityLabel={t('alerts')}>
        <Icon name="bell" size={22} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  bell: { width: 44, height: 44, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
});
