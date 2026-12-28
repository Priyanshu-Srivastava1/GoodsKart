import { formatIndianPhone } from '@goodskart/shared-types';
import { router, useLocalSearchParams } from 'expo-router';
import qrcode from 'qrcode-generator';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, useWindowDimensions, View } from 'react-native';
import { AppText, Banner, Button, Card, Screen, TopRow } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { homeRouteFor, useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/use-api';
import { colors, space } from '@/theme';
import { errorCode } from './phone-challenge';
import { clearWhatsappLogin, getWhatsappLogin, startWhatsappLogin } from './whatsapp-login';

const ASK_EVERY_MS = 2_500;

/**
 * The person sends us a ready-made WhatsApp message, which proves the number is theirs. This page keeps asking the server
 * whether it has arrived, then signs in. On a computer they scan a QR code with their phone instead.
 */
export function WhatsappLoginScreen() {
  const t = useT();
  const { signIn } = useAuth();
  const wide = useWindowDimensions().width >= 960;
  const { phone = '' } = useLocalSearchParams<{ phone: string }>();
  const [attempt, setAttempt] = useState(() => getWhatsappLogin(phone));
  const [problem, setProblem] = useState<'wrong_number' | 'hidden_number'>();
  const [error, setError] = useState<string>();
  const [opened, setOpened] = useState(false);
  const [loading, setLoading] = useState(false);
  const newPassword = useRef(attempt?.newPassword);

  const link = useMemo(
    () => (attempt ? `https://wa.me/${attempt.number}?text=${encodeURIComponent(t('waMessage', { code: attempt.code }))}` : ''),
    [attempt, t],
  );
  const qr = useMemo(() => {
    if (!wide || !link) return undefined;
    // Short and in English: Hindi letters in a link make the squares too small to scan.
    const code = qrcode(0, 'M');
    code.addData(`https://wa.me/${attempt!.number}?text=${encodeURIComponent(`GoodsKart sign-in code: ${attempt!.code}\nSend only if you are signing in yourself.`)}`);
    code.make();
    return code.createDataURL(6, 12);
  }, [wide, link, attempt]);

  useEffect(() => {
    if (!attempt) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      try {
        const result = await api.auth.whatsappFinish(attempt.secret, newPassword.current);
        if (result.status === 'done') {
          // Even if the page was left meanwhile, the code is used up now, so the sign-in must be kept.
          clearWhatsappLogin();
          await signIn(result.session);
          router.replace(homeRouteFor(result.session.user, result.session.needsOnboarding));
          return;
        }
        if (stopped) return;
        setError(undefined);
        setProblem(result.status === 'waiting' ? undefined : result.status);
      } catch (e) {
        if (stopped) return;
        const code = errorCode(e);
        if (code === 'WHATSAPP_EXPIRED') {
          clearWhatsappLogin();
          setAttempt(undefined);
          return;
        }
        setError(errorMessage(e));
        // No network, or a server that is waking up: keep asking. Anything else (suspended account) is final.
        if (code !== 'NETWORK' && !(e instanceof Error && 'status' in e && Number(e.status) >= 500)) {
          clearWhatsappLogin();
          return;
        }
      }
      if (!stopped) timer = setTimeout(ask, ASK_EVERY_MS);
    };
    timer = setTimeout(ask, ASK_EVERY_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [attempt, signIn]);

  const again = async () => {
    setLoading(true);
    setError(undefined);
    setProblem(undefined);
    setOpened(false);
    try {
      setAttempt(await startWhatsappLogin(phone, newPassword.current));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen
      footer={
        attempt ? (
          <Button
            title={t(opened ? 'waOpenAgain' : 'waOpen')}
            onPress={() => {
              setOpened(true);
              void Linking.openURL(link);
            }}
          />
        ) : (
          <Button title={t('waNewCode')} loading={loading} onPress={again} />
        )
      }>
      <TopRow back />
      <View style={{ gap: space.xs }}>
        <AppText variant="h1">{t('waTitle')}</AppText>
        <AppText variant="body" color="textMuted">{t('waSub', { phone: formatIndianPhone(phone) })}</AppText>
      </View>
      {error ? <Banner icon="alert-circle" tint="red" failed title={error} /> : null}
      {attempt ? (
        <>
          {problem ? <Banner icon="alert-circle" tint="red" title={t(problem === 'wrong_number' ? 'waWrongNumber' : 'waHiddenNumber', { phone: formatIndianPhone(phone) })} /> : null}
          <Card>
            <View style={{ gap: space.md, alignItems: qr ? 'center' : 'flex-start' }}>
              {qr ? (
                <>
                  <AppText variant="bodyStrong">{t('waScan')}</AppText>
                  <Image source={{ uri: qr }} style={{ width: 220, height: 220 }} accessibilityLabel={t('waScan')} />
                </>
              ) : null}
              <AppText variant="small" color="textMuted" align={qr ? 'center' : 'left'}>{t('waByHand', { number: `+${attempt.number}` })}</AppText>
              <AppText variant="h2" selectable>{attempt.code}</AppText>
            </View>
          </Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <ActivityIndicator size="small" color={colors.primary} />
            <AppText variant="small" color="textMuted" style={{ flex: 1 }}>{t(opened ? 'waWaiting' : 'waReady')}</AppText>
          </View>
        </>
      ) : error ? null : (
        <Banner icon="clock" tint="amber" title={t('waExpired')} />
      )}
    </Screen>
  );
}
