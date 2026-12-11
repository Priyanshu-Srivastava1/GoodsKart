import { DriverHome } from '@/features/driver/DriverHome';
import { SupplierHome } from '@/features/supplier/SupplierHome';
import { useAuth } from '@/lib/auth';

/** Home tab: suppliers and drivers get different dashboards. */
export default function HomeRoute() {
  const { user } = useAuth();
  return user?.role === 'DRIVER' ? <DriverHome /> : <SupplierHome />;
}
