import { formatIndianPhone } from '@goodskart/shared-types';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText, Banner, Button, OtpInput, Screen, StepBar, TopRow } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { homeRouteFor, useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/use-api';
import { space } from '@/theme';

/** Sign-up step 2: the 6-digit code. Existing users go straight to Home. */
export function VerifyOtpScreen() {
  const t = useT();
  const { phone = '', devCode: initialDevCode } = useLocalSearchParams<{ phone: string; devCode?: string }>();
  // Development only: the API returns the code when OTP_DEV_LOG=true, since no SMS is sent.
  const [devCode, setDevCode] = useState(initialDevCode);
  const { signIn } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [seconds, setSeconds] = useState(30);

  useEffect(() => {
    if (seconds <= 0) return;
    const id = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [seconds]);

  const verify = async (value = code) => {
    if (value.length !== 6) return;
    setLoading(true);
    setError(undefined);
    try {
      const session = await api.auth.verifyOtp(phone, value);
      await signIn(session);
      router.replace(homeRouteFor(session.user, session.needsOnboarding));
    } catch (e) {
      setError(errorMessage(e));
      setCode('');
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    try {
      const r = await api.auth.requestOtp(phone);
      setSeconds(r.retryAfterSeconds);
      setDevCode(r.devCode);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Screen footer={<Button title={t('verify')} loading={loading} disabled={code.length !== 6} onPress={() => verify()} />}>
      <TopRow back />
      <StepBar step={2} total={4} />
      <View style={{ gap: space.xs }}>
        <AppText variant="h1">{t('enterCode')}</AppText>
        <AppText variant="body" color="textMuted">{t('sentTo', { phone: formatIndianPhone(phone) })}</AppText>
      </View>
      <OtpInput
        value={code}
        error={!!error}
        onChange={(v) => {
          setCode(v);
          setError(undefined);
          if (v.length === 6) void verify(v);
        }}
      />
      {devCode ? <Banner icon="info" tint="blue" title={`Test code: ${devCode}`} message="Shown only in development. No SMS is sent." /> : null}
      {error ? <Banner icon="alert-circle" tint="red" title={error} /> : null}
      {seconds > 0 ? (
        <AppText variant="small" color="textMuted">{t('resendIn', { s: `0:${String(seconds).padStart(2, '0')}` })}</AppText>
      ) : (
        <Pressable onPress={resend} hitSlop={10} accessibilityRole="button">
          <AppText variant="bodyStrong" color="primary">{t('resend')}</AppText>
        </Pressable>
      )}
    </Screen>
  );
}
