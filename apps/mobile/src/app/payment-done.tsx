import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';

/**
 * Website: the checkout page comes back here (http://<site>/payment-done?bookingId=…&status=paid) after a full
 * page load, so there is nothing to go back to and we open the shipment, which re-reads the payment status.
 * Phone app: Razorpay hosted checkout returns to goodskart://payment-done?bookingId=… (or exp://…/--/payment-done in Expo Go).
 * Usually the in-app browser closes itself and this page never shows; if the link opened the app instead,
 * go to the shipment, which re-reads the payment status from the server.
 */
export default function PaymentDone() {
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>();
  const canGoBack = router.canGoBack();
  useEffect(() => {
    if (canGoBack) router.back();
  }, [canGoBack]);
  if (canGoBack) return null;
  return <Redirect href={bookingId ? `/market/track/${bookingId}` : '/bookings'} />;
}
