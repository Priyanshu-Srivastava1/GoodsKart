import { setChallenge } from './phone-challenge';

export async function requestPhoneCode(phone: string) {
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
