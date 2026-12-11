import { ActivityIndicator, View } from 'react-native';
import { colors } from '@/theme';

/**
 * Shown while the saved sign-in is being read. On the website a page can be opened directly (refresh, a shared
 * link, coming back from payment), and without this wait the role-based tabs would redirect before we know
 * who is signed in (e.g. /loads bounced a driver to /trips).
 */
export function PageLoading() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
}
