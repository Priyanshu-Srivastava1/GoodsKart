import { formatIndianPhone, type DocumentRecord, type DocumentType, type KycStatus } from '@goodskart/shared-types';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { AppText, Avatar, Button, Card, CardSkeleton, ErrorState, Icon, IconTile, ListRow, PageTitle, Screen, SectionHeader, StatusPill } from '@/components/ui';
import { LangToggle, useI18n } from '@/i18n';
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
    <Screen refreshing={docs.refreshing} onRefresh={() => { void docs.refetch(); void extra.refetch(); }}>
      <PageTitle title={t('tabProfile')} />
      <Card tone="dark" style={styles.identity}>
        <View style={styles.glow} />
        <View style={styles.avatarRing}>
          <Avatar name={user.name} size={64} tone="blue" />
          {user.kycStatus === 'VERIFIED' ? (
            <View style={styles.tick}><Icon name="check" size={12} color="textInverse" /></View>
          ) : null}
        </View>
        <View style={{ flex: 1, gap: 4, minWidth: 0 }}>
          <AppText variant="h2" color="textInverse" numberOfLines={1}>{user.name ?? '—'}</AppText>
          <AppText variant="small" color="textInverseMuted">{user.phone ? formatIndianPhone(user.phone) : user.email}</AppText>
          <View style={styles.pills}>
            <StatusPill label={isDriver ? t('driver') : t('supplier')} tint="navy" />
            <StatusPill label={kycText(t, user.kycStatus)} tint={kycTint[user.kycStatus]} />
          </View>
        </View>
      </Card>

      {docs.loading || extra.loading ? (
        <CardSkeleton lines={2} />
      ) : docs.error ? (
        <ErrorState message={docs.error} onRetry={docs.refetch} />
      ) : (
        <Card style={{ gap: space.md }} onPress={() => router.push('/account/documents')}>
          <View style={styles.between}>
            <IconTile name={percent === 100 ? 'shield' : 'clipboard'} tint={percent === 100 ? 'green' : 'blue'} size={38} />
            <AppText variant="h3" style={{ flex: 1 }}>{t('profilePercent', { n: percent })}</AppText>
            <Icon name="chevron-right" color="textMuted" />
          </View>
          <View style={styles.bar}><View style={[styles.barFill, { width: `${percent}%` }]} /></View>
          <AppText variant="small" color="textMuted">
            {user.kycStatus === 'VERIFIED' ? (isDriver ? t('verifiedCanTake') : t('verifiedCanBook')) : docsLeft === 0 ? t('allDocsDone') : docsLeft === 1 ? t('oneDocLeft') : t('docsLeft', { n: docsLeft })}
          </AppText>
        </Card>
      )}

      <SectionHeader title={t('myDocuments')} />
      <Card padded={false}>
        {states.map((d, i) => (
          <ListRow
            key={d.type}
            icon="file-text"
            tint={docTint[d.state]}
            title={t(`d_${d.type}`)}
            subtitle={!isDriver && d.type !== 'OTHER' ? t('gstOrPan') : d.optional ? t('optional') : undefined}
            right={<StatusPill label={t(`doc_${d.state}`)} tint={docTint[d.state]} />}
            onPress={() => router.push(docRoute(d.type))}
            last={i === states.length - 1}
          />
        ))}
      </Card>

      <Card padded={false}>
        {isDriver ? (
          <>
            <ListRow icon="truck" tint="green" title={t('myTruck')} onPress={() => router.push('/account/vehicles')} />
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
        <ListRow icon="globe" tint="sky" title={t('language')} right={<LangToggle />} onPress={() => setLang(lang === 'en' ? 'hi' : 'en')} last />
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
      <AppText variant="caption" color="textSubtle" align="center">GoodsKart v0.2.0</AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: space.lg, padding: space.xl, overflow: 'hidden' },
  glow: { position: 'absolute', width: 220, height: 220, borderRadius: 110, backgroundColor: colors.primary, opacity: 0.28, right: -90, top: -110 },
  avatarRing: { padding: 3, borderRadius: 40, borderWidth: 2, borderColor: 'rgba(255,255,255,0.18)' },
  tick: { position: 'absolute', right: -2, bottom: -2, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.success, borderWidth: 2, borderColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
  pills: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 2 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  bar: { height: 8, borderRadius: radius.pill, backgroundColor: colors.canvas, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.success },
});
