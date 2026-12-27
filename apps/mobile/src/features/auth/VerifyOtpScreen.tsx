import { formatIndianPhone } from '@goodskart/shared-types';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText, Banner, Button, OtpInput, Screen, TopRow } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { homeRouteFor, useAuth } from '@/lib/auth';
import { space } from '@/theme';
import { requestPhoneCode } from './firebase-phone';
import { getChallenge, getNewPassword, phoneError, setChallenge, setNewPassword } from './phone-challenge';

/** The 6-digit SMS code: signs in, and saves the new password when the person came from "Forgot password?". */
export function VerifyOtpScreen() {
  const t = useT();
  const { phone = '' } = useLocalSearchParams<{ phone: string }>();
  const [challenge, updateChallenge] = useState(() => getChallenge(phone));
  const busy = useRef(false);
  const { signIn } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [seconds, setSeconds] = useState(challenge ? 30 : 0);

  useEffect(() => {
    if (seconds <= 0) return;
    const id = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [seconds]);

  const verify = useCallback(async (value?: string) => {
    if (!challenge || busy.current) return;
    busy.current = true;
    setLoading(true);
    setError(undefined);
    try {
      let session;
      if (challenge.localSignIn) {
        session = await challenge.localSignIn(value ?? '', getNewPassword(phone));
      } else {
        const token = await challenge.token!(value);
        setConfirmed(true);
        session = await api.auth.firebasePhone(token, getNewPassword(phone));
      }
      await signIn(session);
      setChallenge();
      setNewPassword();
      router.replace(homeRouteFor(session.user, session.needsOnboarding));
    } catch (e) {
      setError(phoneError(e, t));
      setCode('');
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, [challenge, phone, signIn, t]);

  useEffect(() => challenge?.onAutomaticVerification?.(() => void verify()), [challenge, verify]);

  const resend = async () => {
    if (busy.current || seconds > 0) return;
    busy.current = true;
    setLoading(true);
    setError(undefined);
    try {
      await requestPhoneCode(phone);
      updateChallenge(getChallenge(phone));
      setConfirmed(false);
      setCode('');
      setSeconds(30);
    } catch (e) {
      setError(phoneError(e, t));
    } finally {
      busy.current = false;
      setLoading(false);
    }
  };

  return (
    <Screen footer={<Button title={t(confirmed ? 'retry' : 'verify')} loading={loading} disabled={!challenge || (!confirmed && code.length !== 6)} onPress={() => verify(code)} />}>
      <TopRow back />
      <View style={{ gap: space.xs }}>
        <AppText variant="h1">{t('enterCode')}</AppText>
        <AppText variant="body" color="textMuted">{t('sentTo', { phone: formatIndianPhone(phone) })}</AppText>
      </View>
      {challenge?.testCode ? <Banner icon="info" tint="amber" title={t('testCode', { code: challenge.testCode })} /> : null}
      <OtpInput
        value={code}
        error={!!error}
        onChange={(v) => {
          setCode(v);
          setError(undefined);
          if (v.length === 6) void verify(v);
        }}
      />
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
