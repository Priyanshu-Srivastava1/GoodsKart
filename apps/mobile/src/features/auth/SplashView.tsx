import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText, Logo } from '@/components/ui';
import { useT } from '@/i18n';
import { homeRouteFor, useAuth } from '@/lib/auth';
import { colors, space } from '@/theme';

const MIN_SPLASH_MS = 1200;

export function SplashView() {
  const t = useT();
  const { status, waiting, user, needsOnboarding } = useAuth();
  const scale = useRef(new Animated.Value(0.85)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const truckX = useRef(new Animated.Value(-1)).current;
  const startedAt = useRef(Date.now()).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, friction: 6 }),
      Animated.timing(fade, { toValue: 1, duration: 500, useNativeDriver: true }),
      Animated.loop(
        Animated.timing(truckX, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ),
    ]).start();
  }, [scale, fade, truckX]);

  useEffect(() => {
    if (status === 'loading') return;
    const wait = Math.max(0, MIN_SPLASH_MS - (Date.now() - startedAt));
    const timer = setTimeout(() => router.replace(homeRouteFor(user, needsOnboarding)), wait);
    return () => clearTimeout(timer);
  }, [status, user, needsOnboarding, startedAt]);

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.glow} />
      <Animated.View style={{ opacity: fade, transform: [{ scale }], alignItems: 'center', gap: space.lg }}>
        <Logo height={34} onDark />
        <AppText variant="eyebrow" color="textInverse" style={{ opacity: 0.7 }}>
          Move Goods. Move India.
        </AppText>
      </Animated.View>
      <View style={styles.footer}>
        <View style={styles.track}>
          <Animated.View
            style={[
              styles.progress,
              { transform: [{ translateX: truckX.interpolate({ inputRange: [-1, 1], outputRange: [-120, 120] }) }] },
            ]}
          />
        </View>
        <AppText variant="caption" color="textInverse" align="center" style={{ opacity: waiting ? 1 : 0.7 }}>
          {waiting ? t('waitingForServer') : 'Connecting suppliers and truckers across India'}
        </AppText>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
  glow: {
    position: 'absolute',
    width: 420,
    height: 420,
    borderRadius: 210,
    backgroundColor: colors.primary,
    top: '16%',
    opacity: 0.22,
  },
  footer: { position: 'absolute', bottom: 56, alignItems: 'center', gap: space.md, maxWidth: 360, paddingHorizontal: space.xl },
  track: { width: 120, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)', overflow: 'hidden' },
  progress: { width: 48, height: 4, borderRadius: 2, backgroundColor: colors.accent },
});
