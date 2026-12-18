import { ActivityIndicator, View } from 'react-native';
import { useT } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { colors, space } from '@/theme';
import { AppText } from './AppText';

/**
 * Shown while the saved sign-in is being read. On the website a page can be opened directly (refresh, a shared
 * link, coming back from payment), and without this wait the role-based tabs would redirect before we know
 * who is signed in (e.g. /loads bounced a driver to /trips).
 */
export function PageLoading() {
  const t = useT();
  const { waiting } = useAuth();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background, gap: space.lg, padding: space.xl }}>
      <ActivityIndicator size="large" color={colors.primary} />
      {waiting ? <AppText variant="body" color="textMuted" align="center">{t('waitingForServer')}</AppText> : null}
    </View>
  );
}
