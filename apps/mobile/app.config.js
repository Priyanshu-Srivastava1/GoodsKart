// Extends app.json with values from the environment (app.json itself cannot read env vars).
// Google Maps keys are only needed for a development / store build. Expo Go needs none:
// it shows Apple Maps on iPhone and Google Maps on Android with Expo's own key.
//   GOOGLE_MAPS_ANDROID_KEY  Maps SDK for Android key (restricted to package in.goodskart.app + SHA-1)
//   GOOGLE_MAPS_IOS_KEY      optional, Maps SDK for iOS key; also set EXPO_PUBLIC_IOS_GOOGLE_MAPS=1 to use Google tiles on iPhone
module.exports = ({ config }) => {
  const android = process.env.GOOGLE_MAPS_ANDROID_KEY;
  const ios = process.env.GOOGLE_MAPS_IOS_KEY;
  const plugins = [...(config.plugins ?? [])];
  if (android || ios) {
    plugins.push(['react-native-maps', { ...(android ? { androidGoogleMapsApiKey: android } : {}), ...(ios ? { iosGoogleMapsApiKey: ios } : {}) }]);
  }
  return { ...config, plugins };
};
