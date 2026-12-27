/** The website's Firebase project. These values are public by design: they ship to the browser. */
export const firebaseOptions = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || 'AIzaSyCr4E5Q2GZsqA7ns1h81AnLvC8RwIM5Alc',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || 'goodskart-33e44.firebaseapp.com',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'goodskart-33e44',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '1:1068171853714:web:b3c1007bea510efcee8b4b',
};
