import { getApps, initializeApp } from 'firebase/app';
import { initializeAuth, inMemoryPersistence, RecaptchaVerifier, signInWithPhoneNumber, signOut } from 'firebase/auth';
import { firebaseOptions } from './firebase-options';
import { setChallenge } from './phone-challenge';

function initializePhoneAuth() {
  const name = 'goodskart-phone';
  const app = getApps().find((item) => item.name === name) ?? initializeApp(firebaseOptions, name);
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
