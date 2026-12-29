import { indianPhoneSchema } from '@goodskart/validation';
import { router, useLocalSearchParams } from 'expo-router';
import type { PhoneLoginMethod } from '@goodskart/shared-types';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { AppText, Banner, Button, GoogleLogo, Icon, PasswordField, Screen, Segmented, TextField } from '@/components/ui';
import { LangChooser, useT } from '@/i18n';
import { api } from '@/lib/api';
import { homeRouteFor, useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/use-api';
import { googleAvailable, googleIdToken } from './google';
import { newPasswordError } from './password-check';
import { errorCode, phoneError, setNewPassword } from './phone-challenge';
import { requestSmsCode } from './sms-code';
import { phoneLoginMethod, startWhatsappLogin } from './whatsapp-login';
import { colors, radius, space } from '@/theme';

type Mode = 'signin' | 'signup' | 'code' | 'reset';

/**
 * Sign in or create an account with a mobile number and a password. A WhatsApp message (or an SMS code: the server picks)
 * is the other way in, and the way back in after a forgotten password. On a computer screen a short "what is GoodsKart" panel sits on the left.
 */
export function WelcomeScreen() {
  const t = useT();
  const { signIn } = useAuth();
  const wide = useWindowDimensions().width >= 960;
  const params = useLocalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<Mode>(params.mode === 'signup' ? 'signup' : 'signin');
  const [form, setForm] = useState({ name: '', phone: '', password: '', again: '' });
  const [errors, setErrors] = useState<Partial<Record<keyof typeof form, string>>>({});
  const [serverError, setServerError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [method, setMethod] = useState<PhoneLoginMethod>();
  const sending = useRef(false);

  useEffect(() => {
    phoneLoginMethod().then(setMethod, () => undefined);
  }, []);

  const choosing = mode === 'signup' || mode === 'reset';
  /** Proving the number instead of typing a password. */
  const proving = mode === 'code' || mode === 'reset';
  const whatsapp = method === 'whatsapp';

  const go = (next: Mode) => {
    setMode(next);
    setErrors({});
    setServerError(undefined);
    setForm((f) => ({ ...f, password: '', again: '' }));
  };
  const set = (k: keyof typeof form) => (v: string) => {
    setForm((f) => ({ ...f, [k]: k === 'phone' ? v.replace(/\D/g, '') : v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const submit = async () => {
    if (sending.current) return;
    setServerError(undefined);
    const parsed = indianPhoneSchema.safeParse(form.phone);
    const e: typeof errors = {
      name: mode === 'signup' && form.name.trim().length < 2 ? t('nameRequired') : undefined,
      phone: parsed.success ? undefined : t('phoneInvalid'),
      password: choosing ? newPasswordError(form.password, form.phone, t) : mode === 'signin' && !form.password ? t('passwordRequired') : undefined,
      again: choosing && form.again !== form.password ? t('passwordMismatch') : undefined,
    };
    setErrors(e);
    if (!parsed.success || Object.values(e).some(Boolean)) return;
    const phone = parsed.data;
    sending.current = true;
    setLoading(true);
    try {
      if (proving && (await phoneLoginMethod()) === 'whatsapp') {
        await startWhatsappLogin(phone, mode === 'reset' ? form.password : undefined);
        router.push({ pathname: '/whatsapp', params: { phone } });
      } else if (proving) {
        setNewPassword(mode === 'reset' ? { phone, password: form.password } : undefined);
        await requestSmsCode(phone);
        router.push({ pathname: '/verify', params: { phone } });
      } else {
        const session = mode === 'signup'
          ? await api.auth.passwordSignUp({ name: form.name.trim(), phone, password: form.password })
          : await api.auth.passwordSignIn(phone, form.password);
        await signIn(session);
        router.replace(homeRouteFor(session.user, session.needsOnboarding));
      }
    } catch (err) {
      const code = errorCode(err);
      if (code === 'PHONE_TAKEN') {
        go('signin');
        setServerError(t('phoneTaken'));
      } else setServerError(code === 'BAD_CREDENTIALS' ? t('loginWrong') : phoneError(err, t));
    } finally {
      sending.current = false;
      setLoading(false);
    }
  };

  const google = async () => {
    if (sending.current) return;
    sending.current = true;
    setServerError(undefined);
    setGoogleBusy(true);
    try {
      const token = await googleIdToken(t);
      if (!token) return;
      const session = await api.auth.google(token);
      await signIn(session);
      router.replace(homeRouteFor(session.user, session.needsOnboarding));
    } catch (err) {
      setServerError(errorMessage(err));
    } finally {
      sending.current = false;
      setGoogleBusy(false);
    }
  };

  const eye = { showLabel: t('showPassword'), hideLabel: t('hidePassword') };
  const page = (
    <Screen
      footer={
        <View style={{ gap: space.sm }}>
          {/* Next to the button, so it is seen even when a long form is scrolled. */}
          {serverError ? <Banner icon="alert-circle" tint="red" title={serverError} /> : null}
          <Button title={t(proving ? (whatsapp ? 'waContinue' : 'getOtp') : mode === 'signup' ? 'createAccount' : 'signIn')} loading={loading} onPress={submit} disabled={googleBusy} />
          {proving ? <AppText variant="caption" color="textMuted" align="center">{t(whatsapp ? 'waNote' : method === 'otp' ? 'otpNote' : 'smsNote')}</AppText> : null}
        </View>
      }>
      {/* Language first, in both scripts, so a Hindi reader can switch before reading anything else. */}
      <LangChooser />
      {wide ? (
        <View style={{ gap: space.xs }}>
          <AppText variant="h1">{t('welcomeTitle')}</AppText>
          <AppText variant="body" color="textMuted">{t('welcomeSub')}</AppText>
        </View>
      ) : mode === 'reset' ? null : (
        <View style={styles.hero}>
          <View style={styles.heroGlow} />
          <View style={styles.heroRoad}>
            {Array.from({ length: 7 }).map((_, i) => <View key={i} style={styles.heroDash} />)}
          </View>
          <View style={styles.logo}><Icon name="truck" size={28} color="textInverse" /></View>
          <View style={{ gap: space.xs }}>
            <AppText variant="eyebrow" color="accent">{t('tagline')}</AppText>
            <AppText variant="h1" color="textInverse">{t('welcomeTitle')}</AppText>
            <AppText variant="body" color="textInverseMuted">{t('welcomeSub')}</AppText>
          </View>
          <View style={styles.heroChips}>
            <HeroChip icon="truck" label={t('iDrive')} />
            <HeroChip icon="package" label={t('iSend')} />
          </View>
        </View>
      )}
      {mode === 'reset' ? (
        <View style={{ gap: space.xs }}>
          <AppText variant="h2">{t('forgotPassword')}</AppText>
          <AppText variant="body" color="textMuted">{t(whatsapp ? 'waForgotSub' : 'forgotSub')}</AppText>
        </View>
      ) : (
        <Segmented
          value={mode === 'signup' ? 'signup' : 'signin'}
          onChange={go}
          options={[{ value: 'signin', label: t('signIn') }, { value: 'signup', label: t('createAccount') }]}
        />
      )}
      {(googleAvailable || whatsapp) && !proving ? (
        <View style={{ gap: space.lg }}>
          {googleAvailable ? <Button title={t('continueGoogle')} variant="secondary" left={<GoogleLogo />} loading={googleBusy} disabled={loading} onPress={google} /> : null}
          {whatsapp ? <Button title={t('waContinue')} variant="secondary" left={<Icon name="message-circle" size={20} color="success" />} disabled={loading || googleBusy} onPress={() => go('code')} /> : null}
          <View style={styles.or}>
            <View style={styles.orLine} />
            <AppText variant="caption" color="textMuted">{t('or')}</AppText>
            <View style={styles.orLine} />
          </View>
        </View>
      ) : null}
      {mode === 'signup' ? (
        <TextField label={t('yourName')} autoCapitalize="words" autoComplete="name" maxLength={80} value={form.name} onChangeText={set('name')} error={errors.name} />
      ) : null}
      <TextField
        label={t('mobileNumber')}
        prefix="+91"
        keyboardType="phone-pad"
        inputMode="numeric"
        autoComplete={(Platform.OS === 'web' ? 'tel-national' : 'tel') as 'tel'}
        maxLength={10}
        value={form.phone}
        onChangeText={set('phone')}
        onSubmitEditing={mode === 'code' ? submit : undefined}
        error={errors.phone}
      />
      {mode === 'code' ? null : (
        <PasswordField
          {...eye}
          label={t(mode === 'reset' ? 'newPassword' : 'password')}
          autoComplete={choosing ? 'new-password' : 'current-password'}
          value={form.password}
          onChangeText={set('password')}
          onSubmitEditing={mode === 'signin' ? submit : undefined}
          error={errors.password}
          hint={choosing ? t('passwordHint') : undefined}
        />
      )}
      {choosing ? (
        <PasswordField {...eye} label={t('confirmPassword')} autoComplete="new-password" value={form.again} onChangeText={set('again')} onSubmitEditing={submit} error={errors.again} />
      ) : null}
      {mode === 'signup' ? null : (
        <View style={styles.links}>
          {mode === 'signin' ? <TextLink label={t('forgotPassword')} onPress={() => go('reset')} /> : null}
          {mode === 'signin' && whatsapp ? null : <TextLink label={t(mode === 'signin' ? 'useSmsCode' : 'usePassword')} onPress={() => go(mode === 'signin' ? 'code' : 'signin')} />}
        </View>
      )}
      <AppText variant="caption" color="textSubtle">{t('termsNote')}</AppText>
      <PolicyLinks />
    </Screen>
  );

  if (!wide) return page;
  return (
    <View style={styles.split}>
      <View style={styles.side}>
        <View style={styles.brand}>
          <View style={styles.logoSm}><Icon name="truck" size={22} color="textInverse" /></View>
          <AppText variant="h3" color="textInverse">Apna Vahaan</AppText>
        </View>
        <AppText variant="eyebrow" color="accent">{t('tagline')}</AppText>
        <AppText variant="display" color="textInverse" style={{ maxWidth: 460 }}>{t('webHeroTitle')}</AppText>
        <View style={{ gap: space.lg, maxWidth: 460 }}>
          <SidePoint icon="truck" title={t('iDrive')} text={t('webHeroDriver')} />
          <SidePoint icon="package" title={t('iSend')} text={t('webHeroSupplier')} />
          <SidePoint icon="smartphone" title={t('webHeroPhoneTitle')} text={t('webHeroPhone')} />
        </View>
      </View>
      <View style={{ flex: 1 }}>{page}</View>
    </View>
  );
}

function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button">
      <AppText variant="smallStrong" color="primary">{label}</AppText>
    </Pressable>
  );
}

/** Terms, Privacy, Refunds, Contact: plain pages in apps/mobile/public (Razorpay checks the live site has them). */
const POLICY_PAGES = [['terms', 'Terms'], ['privacy', 'Privacy'], ['refund', 'Refunds'], ['contact', 'Contact']] as const;
function PolicyLinks() {
  const base = Platform.OS === 'web' ? '' : (process.env.EXPO_PUBLIC_WEBSITE_URL ?? 'https://goodskart.in');
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
      {POLICY_PAGES.map(([slug, label]) => (
        <AppText key={slug} variant="caption" color="primary" accessibilityRole="link" onPress={() => void Linking.openURL(`${base}/${slug}.html`)}>
          {label}
        </AppText>
      ))}
    </View>
  );
}

function HeroChip({ icon, label }: { icon: 'truck' | 'package'; label: string }) {
  return (
    <View style={styles.heroChip}>
      <Icon name={icon} size={14} color="accent" />
      <AppText variant="caption" color="textInverse" numberOfLines={1}>{label}</AppText>
    </View>
  );
}

function SidePoint({ icon, title, text }: { icon: 'truck' | 'package' | 'smartphone'; title: string; text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
      <View style={styles.pointIcon}><Icon name={icon} size={20} color="textInverse" /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyStrong" color="textInverse">{title}</AppText>
        <AppText variant="body" style={{ color: 'rgba(255,255,255,0.72)' }}>{text}</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  or: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  orLine: { flex: 1, height: 1, backgroundColor: colors.border },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: space.md },
  split: { flex: 1, flexDirection: 'row', backgroundColor: colors.background },
  side: { width: '44%', maxWidth: 620, backgroundColor: colors.navy, padding: 56, gap: 40, justifyContent: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.sm, position: 'absolute', top: 40, left: 56 },
  logoSm: { width: 40, height: 40, borderRadius: 13, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  pointIcon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  logo: { width: 56, height: 56, borderRadius: 18, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  hero: { backgroundColor: colors.navy, borderRadius: radius.xxl, padding: space.xl, gap: space.lg, overflow: 'hidden' },
  heroGlow: { position: 'absolute', width: 260, height: 260, borderRadius: 130, backgroundColor: colors.primary, opacity: 0.35, top: -120, right: -90 },
  heroRoad: { position: 'absolute', right: 22, top: 24, flexDirection: 'row', gap: 6, transform: [{ rotate: '-30deg' }], opacity: 0.25 },
  heroDash: { width: 14, height: 3, borderRadius: 2, backgroundColor: colors.accent },
  heroChips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  heroChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
});
