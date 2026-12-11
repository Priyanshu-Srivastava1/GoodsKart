import { Redirect } from 'expo-router';
import { MyTripsScreen } from '@/features/driver/MyTripsScreen';
import { useAuth } from '@/lib/auth';

/** Driver tab "My Trips". Suppliers have Bookings instead. */
export default function TripsRoute() {
  const { user } = useAuth();
  return user?.role === 'DRIVER' ? <MyTripsScreen /> : <Redirect href="/bookings" />;
}
