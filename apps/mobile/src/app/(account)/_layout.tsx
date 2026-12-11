import { Redirect, Stack } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { PageLoading } from '@/components/ui';
import { colors } from '@/theme';

/** Account sub-pages opened from Profile (pushed on top of the tabs). */
export default function AccountLayout() {
  const { status } = useAuth();
  if (status === 'loading') return <PageLoading />;
  if (status === 'signedOut') return <Redirect href="/welcome" />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />;
}
