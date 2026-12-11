import { PostGoodsWizard } from '@/features/supplier/PostGoodsWizard';

/** Book a Truck (?mode=book) or Post Goods opened from Home: same 4 steps as the Post Goods tab. */
export default function MarketPostRoute() {
  return <PostGoodsWizard />;
}
