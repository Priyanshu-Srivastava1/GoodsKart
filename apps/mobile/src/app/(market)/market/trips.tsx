import { Redirect } from 'expo-router';
import { useAuth } from '@/lib/auth';

/** Old link from earlier versions and notifications: trips now live in the My Trips / Bookings tabs. */
export default function OldTripsRoute() {
  const { user } = useAuth();
  return <Redirect href={user?.role === 'DRIVER' ? '/trips' : '/bookings'} />;
}
