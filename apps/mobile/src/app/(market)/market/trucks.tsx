import { Redirect } from 'expo-router';

/** Old "Search trucks" link: trucks are now chosen as the last step of Book a Truck. */
export default function OldTrucksRoute() {
  return <Redirect href="/market/post?mode=book" />;
}
