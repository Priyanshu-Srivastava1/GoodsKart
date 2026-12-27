import { FirebaseError, getApps, initializeApp } from 'firebase/app';
import { browserPopupRedirectResolver, GoogleAuthProvider, initializeAuth, inMemoryPersistence, signInWithPopup, signOut } from 'firebase/auth';

/** These values are public by design: they ship to the browser. The API decides which Google account may enter. */
function googleAuth() {
  const name = 'goodskart-google';
  const app = getApps().find((item) => item.name === name) ?? initializeApp({
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || 'AIzaSyCr4E5Q2GZsqA7ns1h81AnLvC8RwIM5Alc',
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || 'goodskart-33e44.firebaseapp.com',
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'goodskart-33e44',
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '1:1068171853714:web:b3c1007bea510efcee8b4b',
  }, name);
  return initializeAuth(app, { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver });
}

const MESSAGES: Record<string, string> = {
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site and try again.',
  'auth/network-request-failed': 'Could not reach Google. Check your internet and try again.',
  'auth/operation-not-allowed': 'Google sign-in is not switched on in Firebase yet.',
  'auth/unauthorized-domain': 'This web address is not on the Authorized domains list in Firebase yet.',
};

/** Opens Google's own window. Returns a Firebase ID token, or null when the person closes the window. */
export async function googleIdToken(): Promise<string | null> {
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
    throw new Error(MESSAGES[code] ?? 'Google sign-in failed. Please try again.');
  }
}
