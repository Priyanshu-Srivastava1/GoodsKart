import { FirebaseError, getApps, initializeApp } from 'firebase/app';
import { browserPopupRedirectResolver, GoogleAuthProvider, initializeAuth, inMemoryPersistence, signInWithPopup, signOut } from 'firebase/auth';
import type { T } from '@/i18n';
import { firebaseOptions } from './firebase-options';

export const googleAvailable = true;

function googleAuth() {
  const name = 'goodskart-google';
  const app = getApps().find((item) => item.name === name) ?? initializeApp(firebaseOptions, name);
  return initializeAuth(app, { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver });
}

/** Opens Google's own window. Returns the token the API accepts, or null when the person closes the window. */
export async function googleIdToken(t: T): Promise<string | null> {
  const auth = googleAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const { user } = await signInWithPopup(auth, provider);
    const token = await user.getIdToken();
    await signOut(auth);
    return token;
  } catch (e) {
    const code = e instanceof FirebaseError ? e.code : '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return null;
    throw new Error(t(code === 'auth/popup-blocked' ? 'googlePopup' : 'googleFailed'));
  }
}
