import { ApiError } from '@goodskart/api-client';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { api } from '@/lib/api';
import { setChallenge } from './phone-challenge';

/**
 * Expo Go can't load Firebase's native phone sign-in. While developing, use the API's local test codes instead.
 * They exist only when the API runs with LOCAL_OTP_TOOLS=true and never in production.
 */
async function requestLocalCode(phone: string) {
  try {
    const { devCode } = await api.auth.requestOtp(phone);
    setChallenge({ phone, testCode: devCode, localSignIn: (code, newPassword) => api.auth.verifyOtp(phone, code, newPassword) });
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) throw new Error('Expo Go needs LOCAL_OTP_TOOLS=true in apps/api/.env. Set it and restart the API.');
    throw e;
  }
}

export async function requestPhoneCode(phone: string) {
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return requestLocalCode(phone);
  const { getAuth, getIdToken, onAuthStateChanged, signInWithPhoneNumber, signOut } = await import('@react-native-firebase/auth');
  const auth = getAuth();
  if (auth.currentUser) await signOut(auth);
  const number = '+91' + phone;
  const confirmation = await signInWithPhoneNumber(auth, number);
  let idToken: string | undefined;
  setChallenge({
    phone,
    onAutomaticVerification: (ready) => onAuthStateChanged(auth, (user) => {
      if (user?.phoneNumber === number) ready();
    }),
    async token(code) {
      if (!idToken) {
        const current = auth.currentUser;
        const user = current?.phoneNumber === number ? current : code ? (await confirmation.confirm(code))?.user : null;
        if (!user || user.phoneNumber !== number) throw new Error('Request a new verification code.');
        idToken = await getIdToken(user);
        await signOut(auth);
      }
      return idToken;
    },
  });
}
