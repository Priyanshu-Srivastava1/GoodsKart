import { indianPhoneSchema } from '@goodskart/validation';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { AppText, Banner, Button, Icon, Screen, TextField } from '@/components/ui';
import { LangChooser, useT } from '@/i18n';
import { requestPhoneCode } from './firebase-phone';
import { phoneError } from './phone-challenge';
import { colors, radius, space } from '@/theme';

/**
 * Sign-up / sign-in, step 1: mobile number. New and returning users use the same screen. This is the only
 * way in for drivers and suppliers (no email, no password). On a computer screen a short "what is GoodsKart"
 * panel sits on the left.
 */
export function WelcomeScreen() {
  const t = useT();
  const wide = useWindowDimensions().width >= 960;
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string>();
  const [serverError, setServerError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const sending = useRef(false);

  const submit = async () => {
    if (sending.current) return;
    setServerError(undefined);
    const parsed = indianPhoneSchema.safeParse(phone);
    if (!parsed.success) return setError(t('phoneInvalid'));
    setError(undefined);
    sending.current = true;
    setLoading(true);
    try {
      await requestPhoneCode(parsed.data);
      router.push({ pathname: '/verify', params: { phone: parsed.data } });
    } catch (e) {
      setServerError(phoneError(e, t));
    } finally {
      sending.current = false;
      setLoading(false);
    }
  };

  const form = (
    <Screen
      footer={
        <View style={{ gap: space.sm }}>
          <Button title={t('getOtp')} loading={loading} onPress={submit} disabled={phone.replace(/\D/g, '').length < 10} />
          <AppText variant="caption" color="textMuted" align="center">{t('smsNote')}</AppText>
        </View>
      }>
      {/* Language first, in both scripts, so a Hindi reader can switch before reading anything else. */}
      <LangChooser />
      {wide ? (
        <View style={{ gap: space.xs }}>
          <AppText variant="h1">{t('welcomeTitle')}</AppText>
          <AppText variant="body" color="textMuted">{t('welcomeSub')}</AppText>
        </View>
      ) : (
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
      <TextField
        label={t('mobileNumber')}
        prefix="+91"
        keyboardType="phone-pad"
        inputMode="numeric"
        autoComplete={(Platform.OS === 'web' ? 'tel-national' : 'tel') as 'tel'}
        maxLength={10}
        autoFocus
        value={phone}
        onChangeText={(v) => { setPhone(v.replace(/\D/g, '')); setError(undefined); }}
        onSubmitEditing={submit}
        error={error}
      />
      {serverError ? <Banner icon="alert-circle" tint="red" title={serverError} /> : null}
      <AppText variant="caption" color="textSubtle">{t('termsNote')}</AppText>
      <PolicyLinks />
    </Screen>
  );

  if (!wide) return form;
  return (
    <View style={styles.split}>
      <View style={styles.side}>
        <View style={styles.brand}>
          <View style={styles.logoSm}><Icon name="truck" size={22} color="textInverse" /></View>
          <AppText variant="h3" color="textInverse">GoodsKart</AppText>
        </View>
        <AppText variant="eyebrow" color="accent">{t('tagline')}</AppText>
        <AppText variant="display" color="textInverse" style={{ maxWidth: 460 }}>{t('webHeroTitle')}</AppText>
        <View style={{ gap: space.lg, maxWidth: 460 }}>
          <SidePoint icon="truck" title={t('iDrive')} text={t('webHeroDriver')} />
          <SidePoint icon="package" title={t('iSend')} text={t('webHeroSupplier')} />
          <SidePoint icon="smartphone" title={t('webHeroPhoneTitle')} text={t('webHeroPhone')} />
        </View>
      </View>
      <View style={{ flex: 1 }}>{form}</View>
    </View>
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
