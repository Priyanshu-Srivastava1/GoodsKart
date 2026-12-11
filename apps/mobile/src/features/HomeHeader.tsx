import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, Avatar, Icon } from '@/components/ui';
import { LangToggle, useT } from '@/i18n';
import { colors, space } from '@/theme';

/** "Namaste 👋 / Name" with the language switch and alerts bell. */
export function HomeHeader({ name }: { name: string | null | undefined }) {
  const t = useT();
  return (
    <View style={styles.row}>
      <Avatar name={name} size={46} />
      <View style={{ flex: 1, marginLeft: 2 }}>
        <AppText variant="small" color="textMuted">{`${t('namaste')} 👋`}</AppText>
        <AppText variant="h2" numberOfLines={2}>{name ?? ''}</AppText>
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
  bell: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
});
