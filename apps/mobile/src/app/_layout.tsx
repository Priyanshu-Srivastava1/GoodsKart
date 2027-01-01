import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/inter';
import {
  NotoSansDevanagari_400Regular,
  NotoSansDevanagari_500Medium,
  NotoSansDevanagari_600SemiBold,
  NotoSansDevanagari_700Bold,
  NotoSansDevanagari_800ExtraBold,
} from '@expo-google-fonts/noto-sans-devanagari';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { I18nProvider, useI18n } from '@/i18n';
import { AuthProvider } from '@/lib/auth';
// Registers the background trip-location task at startup (dev/production builds only; a no-op in Expo Go).
import '@/lib/trip-location';
import { colors } from '@/theme';

void SplashScreen.preventAutoHideAsync();

/** On a slow connection, open with the device's own letters after this long instead of waiting for ours. */
const FONT_WAIT_MS = 4_000;
const BOOT_MAX_MS = 20_000;

const hindiFonts = {
  NotoSansDevanagari_400Regular,
  NotoSansDevanagari_500Medium,
  NotoSansDevanagari_600SemiBold,
  NotoSansDevanagari_700Bold,
  NotoSansDevanagari_800ExtraBold,
};
const onWeb = Platform.OS === 'web';

/** Website: 1 MB of Hindi letters, downloaded only in Hindi. Until they arrive the device shows its own Hindi font. */
function HindiFonts() {
  useFonts(hindiFonts);
  return null;
}
function HindiFontsIfNeeded() {
  const { lang } = useI18n();
  return onWeb && lang === 'hi' ? <HindiFonts /> : null;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
    ...(onWeb ? {} : hindiFonts),
  });
  const [waitedEnough, setWaitedEnough] = useState(false);
  const ready = fontsLoaded || !!fontError || waitedEnough;

  useEffect(() => {
    const timer = setTimeout(() => setWaitedEnough(true), FONT_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready) return;
    void SplashScreen.hideAsync();
    if (!onWeb) return;
    // Website: public/index.html shows a loading screen (#boot) while the code downloads. Each page is its own
    // download, so keep that screen until the first page has something on it.
    const since = Date.now();
    const timer = setInterval(() => {
      if (!document.getElementById('root')?.innerText.trim() && Date.now() - since < BOOT_MAX_MS) return;
      document.getElementById('boot')?.remove();
      clearInterval(timer);
    }, 100);
    return () => clearInterval(timer);
  }, [ready]);

  if (!ready) return null;

  return (
    <SafeAreaProvider>
      <I18nProvider>
      <HindiFontsIfNeeded />
      <AuthProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
          <Stack.Screen name="index" options={{ animation: 'fade' }} />
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(onboarding)" />
          <Stack.Screen name="(app)" options={{ animation: 'fade' }} />
          <Stack.Screen name="(account)" />
          <Stack.Screen name="(market)" />
          <Stack.Screen name="payment-done" options={{ animation: 'none' }} />
        </Stack>
      </AuthProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}
