import { Redirect, Stack } from 'expo-router';
import { homeRouteFor, useAuth } from '@/lib/auth';
import { PageLoading } from '@/components/ui';
import { colors } from '@/theme';

/** Marketplace pages pushed on top of the tabs (post goods, truck search, load details, trips). */
export default function MarketLayout() {
  const { status, user, needsOnboarding } = useAuth();
  if (status === 'loading') return <PageLoading />;
  if (status === 'signedOut') return <Redirect href="/welcome" />;
  if (status === 'signedIn' && (needsOnboarding || !user?.role)) return <Redirect href={homeRouteFor(user, needsOnboarding)} />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />;
}
