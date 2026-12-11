import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { TabBar } from '@/components/domain';
import { homeRouteFor, useAuth } from '@/lib/auth';
import { PageLoading } from '@/components/ui';
import { colors } from '@/theme';

/** Four tabs per role. Driver: Home, Find Loads, My Trips, Profile. Supplier: Home, Post Goods, Bookings, Profile. */
export default function AppLayout() {
  const { status, user, needsOnboarding } = useAuth();
  if (status === 'loading') return <PageLoading />;
  if (status === 'signedOut') return <Redirect href="/welcome" />;
  if (status === 'signedIn' && (needsOnboarding || !user?.role)) return <Redirect href={homeRouteFor(user, needsOnboarding)} />;
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.background } }}>
      <Tabs.Screen name="home" />
      <Tabs.Screen name="loads" />
      <Tabs.Screen name="trips" />
      <Tabs.Screen name="post" />
      <Tabs.Screen name="bookings" />
      <Tabs.Screen name="profile" />
      <Tabs.Screen name="notifications" />
    </Tabs>
  );
}
