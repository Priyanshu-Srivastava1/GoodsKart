import { getApps, initializeApp } from 'firebase/app';
import { initializeAuth, inMemoryPersistence, RecaptchaVerifier, signInWithPhoneNumber, signOut } from 'firebase/auth';
import { setChallenge } from './phone-challenge';

function initializePhoneAuth() {
  const name = 'goodskart-phone';
  const app = getApps().find((item) => item.name === name) ?? initializeApp({
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || 'AIzaSyCr4E5Q2GZsqA7ns1h81AnLvC8RwIM5Alc',
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || 'goodskart-33e44.firebaseapp.com',
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'goodskart-33e44',
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '1:1068171853714:web:b3c1007bea510efcee8b4b',
  }, name);
  return initializeAuth(app, { persistence: inMemoryPersistence });
}

export async function requestPhoneCode(phone: string) {
  const auth = initializePhoneAuth();
  const container = document.createElement('div');
  document.body.appendChild(container);
  let verifier: RecaptchaVerifier | undefined;
  try {
    verifier = new RecaptchaVerifier(auth, container, { size: 'invisible' });
    const confirmation = await signInWithPhoneNumber(auth, '+91' + phone, verifier);
    let idToken: string | undefined;
    setChallenge({ phone, async token(code) {
      if (!idToken) {
        const { user } = await confirmation.confirm(code!);
        idToken = await user.getIdToken();
        await signOut(auth);
      }
      return idToken;
    } });
  } finally {
    verifier?.clear();
    container.remove();
  }
}
