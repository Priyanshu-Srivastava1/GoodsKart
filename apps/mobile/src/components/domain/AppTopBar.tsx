import { StyleSheet, View } from 'react-native';
import { useT } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { colors, space } from '@/theme';
import { AppText, Logo } from '../ui';

/** White top bar on the main tabs: Apna Vahaan logo in the middle, the signed-in role on the right. */
export function AppTopBar() {
  const t = useT();
  const { user } = useAuth();
  const role = user?.role === 'DRIVER' ? t('driver') : user?.role === 'SUPPLIER' ? t('supplier') : null;
  return (
    <View style={styles.bar}>
      <View style={styles.inner}>
        <View style={styles.side} />
        <Logo height={22} />
        <View style={[styles.side, { alignItems: 'flex-end' }]}>
          {role ? (
            <View style={styles.role}>
              <AppText variant="caption" color="primary" style={{ fontWeight: '700' }} numberOfLines={1}>{role}</AppText>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: '#EDF1F6', zIndex: 20 },
  inner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 56, paddingHorizontal: space.lg, width: '100%', maxWidth: 1200, alignSelf: 'center' },
  side: { flex: 1 },
  role: { alignSelf: 'flex-end', backgroundColor: colors.primarySoft, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
});
