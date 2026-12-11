import { Redirect, Stack } from 'expo-router';
import { homeRouteFor, useAuth } from '@/lib/auth';
import { colors } from '@/theme';

export default function AuthLayout() {
  const { status, user, needsOnboarding } = useAuth();
  if (status === 'signedIn') return <Redirect href={homeRouteFor(user, needsOnboarding)} />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />;
}
