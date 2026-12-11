import { Redirect } from 'expo-router';
import { BookingsScreen } from '@/features/supplier/BookingsScreen';
import { useAuth } from '@/lib/auth';

/** Supplier tab "Bookings". Drivers have My Trips instead. */
export default function BookingsRoute() {
  const { user } = useAuth();
  return user?.role === 'SUPPLIER' ? <BookingsScreen /> : <Redirect href="/trips" />;
}
