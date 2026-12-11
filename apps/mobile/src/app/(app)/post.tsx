import { Redirect } from 'expo-router';
import { PostGoodsWizard } from '@/features/supplier/PostGoodsWizard';
import { useAuth } from '@/lib/auth';

/** Supplier tab "Post Goods" (4 steps). Drivers have Find Loads instead. */
export default function PostRoute() {
  const { user } = useAuth();
  return user?.role === 'SUPPLIER' ? <PostGoodsWizard inTab /> : <Redirect href="/loads" />;
}
