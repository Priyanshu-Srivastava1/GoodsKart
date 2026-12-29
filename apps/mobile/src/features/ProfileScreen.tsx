import { formatIndianPhone, type DocumentRecord, type DocumentType, type KycStatus } from '@goodskart/shared-types';
import { router } from 'expo-router';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { AppText, Avatar, Button, Card, CardSkeleton, ErrorState, Icon, IconTile, ListRow, Screen, SectionHeader, StatusPill } from '@/components/ui';
import { LangToggle, useI18n } from '@/i18n';
import { GoogleRow } from '@/features/account/GoogleRow';
import { kycText } from '@/i18n/labels';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/use-api';
import { colors, radius, space, type Tint } from '@/theme';

const kycTint: Record<KycStatus, Tint> = { NOT_STARTED: 'amber', SUBMITTED: 'amber', VERIFIED: 'green', REJECTED: 'red' };
type DocState = 'APPROVED' | 'PENDING' | 'REJECTED' | 'MISSING';
const docTint: Record<DocState, Tint> = { APPROVED: 'green', PENDING: 'amber', REJECTED: 'red', MISSING: 'blue' };

/** Documents each role is asked for. Optional ones never lower the "% complete". */
const DOCS: Record<'DRIVER' | 'SUPPLIER', { type: DocumentType; optional?: boolean }[]> = {
  // Drivers: licence and RC only (no Aadhaar: we ask for no more than verification needs).
  DRIVER: [{ type: 'DRIVING_LICENCE' }, { type: 'VEHICLE_RC' }, { type: 'VEHICLE_INSURANCE', optional: true }],
  SUPPLIER: [{ type: 'GST_CERTIFICATE', optional: true }, { type: 'PAN_CARD', optional: true }, { type: 'OTHER', optional: true }],
};

/** Licence and RC have their own verification pages; everything else is on Documents. */
const docRoute = (type: DocumentType) => (type === 'DRIVING_LICENCE' ? '/account/licence' : type === 'VEHICLE_RC' ? '/account/vehicles' : '/account/documents');

/** Latest upload of a type decides its status. */
function docState(docs: DocumentRecord[], type: DocumentType): DocState {
  const latest = docs.filter((d) => d.type === type).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return latest ? latest.status : 'MISSING';
}
const added = (s: DocState) => s === 'APPROVED' || s === 'PENDING';

/** Profile: who I am, how complete my profile is, document status, a few simple rows, language, log out. */
export function ProfileScreen() {
  const { t, lang, setLang } = useI18n();
  const { user, signOut } = useAuth();
  const isDriver = user?.role === 'DRIVER';
  const role = isDriver ? 'DRIVER' : 'SUPPLIER';
  const docs = useApi(() => api.me.documents());
  // Drivers: rating and trip count, shown only when there is something to show.
  const stats = useApi(async () => (isDriver ? await api.me.driverHome() : null), [isDriver]);
  const extra = useApi(async () => (isDriver ? { trucks: (await api.me.vehicles()).length, addresses: 0 } : { trucks: 0, addresses: (await api.me.addresses()).length }), [isDriver]);
  if (!user) return null;

  const list = docs.data ?? [];
  const states = DOCS[role].map((d) => ({ ...d, state: docState(list, d.type) }));
  // What "complete" means per role. Suppliers need GST or PAN, drivers need licence and RC.
  const checks = isDriver
    ? [!!user.name, (extra.data?.trucks ?? 0) > 0, ...states.filter((d) => !d.optional).map((d) => added(d.state))]
    : [!!user.name, (extra.data?.addresses ?? 0) > 0, added(docState(list, 'GST_CERTIFICATE')) || added(docState(list, 'PAN_CARD'))];
  const percent = Math.round((checks.filter(Boolean).length / checks.length) * 100);
  const docsLeft = isDriver ? states.filter((d) => !d.optional && !added(d.state)).length : checks[2] ? 0 : 1;

  return (
    <Screen refreshing={docs.refreshing} onRefresh={() => { void docs.refetch(); void extra.refetch(); void stats.refetch(); }}>
      <View>
        <AppText variant="caption" color="primary" style={styles.eyebrow}>{t('account')}</AppText>
        <AppText variant="h1" accessibilityRole="header">{isDriver ? t('driverProfile') : t('myProfile')}</AppText>
      </View>
      <Card style={{ gap: space.lg }}>
        <View style={styles.identity}>
          <View>
            <Avatar name={user.name} size={76} square />
            {user.kycStatus === 'VERIFIED' ? (
              <View style={styles.tick}><Icon name="check" size={12} color="textInverse" /></View>
            ) : null}
          </View>
          <View style={{ flex: 1, gap: 4, minWidth: 0 }}>
            <AppText variant="h2" numberOfLines={2}>{user.name ?? '—'}</AppText>
            <View style={styles.pills}>
              <StatusPill label={isDriver ? t('driver') : t('supplier')} tint="blue" />
              <StatusPill label={kycText(t, user.kycStatus, user.hasProof)} tint={kycTint[user.kycStatus]} />
            </View>
            <AppText variant="small" color="textMuted">{user.phone ? formatIndianPhone(user.phone) : user.email}</AppText>
            {stats.data && (stats.data.completedTrips > 0 || stats.data.rating != null) ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Icon name="star" size={14} color="textMuted" />
                <AppText variant="small" color="textMuted">
                  {stats.data.rating != null ? t('ratingTrips', { r: stats.data.rating.toFixed(1), n: stats.data.completedTrips }) : t('tripsDoneCount', { n: stats.data.completedTrips })}
                </AppText>
              </View>
            ) : null}
          </View>
        </View>
        <Button title={t('editProfile')} variant="secondary" size="md" onPress={() => router.push('/account/details')} />
      </Card>

      {docs.loading || extra.loading ? (
        <CardSkeleton lines={2} />
      ) : docs.error ? (
        <ErrorState message={docs.error} onRetry={docs.refetch} />
      ) : (
        <Card style={{ gap: space.md }} onPress={() => router.push('/account/documents')}>
          <View style={styles.progHead}>
            <AppText variant="h3" style={{ flex: 1, minWidth: 120 }}>{t('profilePercent', { n: percent })}</AppText>
            <AppText variant="small" color="textMuted" style={{ flex: 1, minWidth: 140 }}>
              {user.kycStatus === 'VERIFIED' ? (isDriver ? t('verifiedCanTake') : t('verifiedCanBook')) : docsLeft === 0 ? t('allDocsDone') : docsLeft === 1 ? t('oneDocLeft') : t('docsLeft', { n: docsLeft })}
            </AppText>
          </View>
          <View style={styles.bar}><View style={[styles.barFill, { width: `${percent}%` }]} /></View>
        </Card>
      )}

      <SectionHeader title={t('myDocuments')} />
      {states.map((d) => (
        <Card key={d.type} style={styles.docCard} onPress={() => router.push(docRoute(d.type))}>
          <IconTile name="file-text" tint={docTint[d.state]} size={44} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <AppText variant="bodyStrong" numberOfLines={1}>{t(`d_${d.type}`)}</AppText>
            {!isDriver && d.type !== 'OTHER' ? <AppText variant="caption" color="textMuted">{t('gstOrPan')}</AppText> : d.optional ? <AppText variant="caption" color="textMuted">{t('optional')}</AppText> : null}
          </View>
          {d.state === 'APPROVED' ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Icon name="check" size={16} color="success" />
              <AppText variant="smallStrong" color="success">{t('doc_APPROVED')}</AppText>
            </View>
          ) : d.state === 'MISSING' ? (
            <View style={styles.uploadPill}>
              <Icon name="upload" size={14} color="primary" />
              <AppText variant="smallStrong" color="primary">{t('doc_MISSING')}</AppText>
            </View>
          ) : (
            <View style={{ alignSelf: 'center' }}><StatusPill label={t(`doc_${d.state}`)} tint={docTint[d.state]} /></View>
          )}
        </Card>
      ))}

      <Card padded={false}>
        {isDriver ? (
          <>
            <ListRow icon="truck" tint="green" title={t('myTruck')} onPress={() => router.push('/account/vehicles')} />
            <ListRow icon="smartphone" tint="green" title={t('myUpi')} onPress={() => router.push('/account/upi')} />
            <ListRow icon="map-pin" tint="green" title={t('availabilityRoutes')} onPress={() => router.push('/account/availability')} />
            <ListRow icon="credit-card" tint="green" title={t('licenceAndBase')} onPress={() => router.push('/account/business')} />
          </>
        ) : (
          <>
            <ListRow icon="briefcase" tint="green" title={t('businessDetails')} onPress={() => router.push('/account/business')} />
            <ListRow icon="map-pin" tint="green" title={t('savedAddresses')} onPress={() => router.push('/account/addresses')} />
            <ListRow icon="credit-card" tint="green" title={t('myPayments')} onPress={() => router.push('/account/payments')} />
          </>
        )}
        <ListRow icon="user" tint="blue" title={t('personalDetails')} onPress={() => router.push('/account/details')} />
        <ListRow icon="lock" tint="blue" title={t(user.hasPassword ? 'changePassword' : 'createPassword')} onPress={() => router.push('/account/password')} />
        <GoogleRow />
        <ListRow icon="globe" tint="sky" title={t('language')} right={<LangToggle />} onPress={() => setLang(lang === 'en' ? 'hi' : 'en')} />
        <ListRow
          icon="help-circle"
          tint="violet"
          title={t('helpSupport')}
          // The same Contact page the welcome screen links to (served with the website).
          onPress={() => void Linking.openURL(`${Platform.OS === 'web' ? '' : (process.env.EXPO_PUBLIC_WEBSITE_URL ?? 'https://goodskart.in')}/contact.html`)}
          last
        />
      </Card>

      <Button
        title={t('logout')}
        variant="danger"
        iconLeft="log-out"
        onPress={async () => {
          await signOut();
          router.replace('/welcome');
        }}
      />
      <AppText variant="caption" color="textSubtle" align="center">Apna Vahaan v0.2.0</AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  eyebrow: { fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  identity: { flexDirection: 'row', alignItems: 'flex-start', gap: space.lg },
  tick: { position: 'absolute', right: -4, bottom: -4, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.success, borderWidth: 2, borderColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  progHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: space.md },
  docCard: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  uploadPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, minHeight: 34, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.primaryTint, backgroundColor: colors.primarySoft },
  pills: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 2 },
  bar: { height: 8, borderRadius: radius.pill, backgroundColor: colors.canvas, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.success },
});
