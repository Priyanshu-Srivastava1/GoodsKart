import { Redirect } from 'expo-router';

/** Sign-in and sign-up are one flow now: the mobile number screen. Kept so old links still work. */
export default function Legacy() {
  return <Redirect href="/welcome" />;
}
