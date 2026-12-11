import { Redirect } from 'expo-router';
import { FindLoadsScreen } from '@/features/driver/FindLoadsScreen';
import { useAuth } from '@/lib/auth';

/** Driver tab "Find Loads". Suppliers have Bookings instead. */
export default function LoadsRoute() {
  const { user } = useAuth();
  return user?.role === 'DRIVER' ? <FindLoadsScreen /> : <Redirect href="/bookings" />;
}
