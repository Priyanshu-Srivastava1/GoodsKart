import { Redirect } from 'expo-router';

/** Sign-in and sign-up share the welcome screen. Kept so /login links work. */
export default function Legacy() {
  return <Redirect href={{ pathname: '/welcome', params: { mode: 'signin' } }} />;
}
