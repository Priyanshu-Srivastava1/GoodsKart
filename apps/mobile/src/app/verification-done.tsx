import { Redirect, router } from 'expo-router';
import { useEffect } from 'react';

/**
 * DigiLocker sends the browser to goodskart://verification-done?session=… (DIGILOCKER_APP_RETURN_URL).
 * The truck / licence page polls the result itself, so just return to it.
 */
export default function VerificationDone() {
  const canGoBack = router.canGoBack();
  useEffect(() => {
    if (canGoBack) router.back();
  }, [canGoBack]);
  return canGoBack ? null : <Redirect href="/profile" />;
}
