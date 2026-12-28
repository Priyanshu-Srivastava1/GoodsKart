import {
  PARIVAHAN_SOURCE,
  PARIVAHAN_URL,
  registrySourceLabel,
  VERIFICATION_CONSENT_TEXT,
  type LicenceRegistryDetails,
  type RegistryCheck,
  type VehicleRegistryDetails,
  type VerificationKind,
  type VerificationStartResult,
} from '@goodskart/shared-types';
import type { VerificationConsentBody } from '@goodskart/api-client';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { AppText, Banner, Button, Card, Checkbox, KeyValue, StatusPill } from '@/components/ui';
import { useI18n, type StringKey } from '@/i18n';
import { shortDate } from '@/i18n/labels';
import { api } from '@/lib/api';
import { errorMessage, useApi } from '@/lib/use-api';
import { space, type Tint } from '@/theme';

const registryTint: Record<RegistryCheck, Tint> = { NOT_CHECKED: 'navy', MATCHED: 'green', NOT_FOUND: 'red', MISMATCH: 'red', UNAVAILABLE: 'amber' };

/** The pill for a check. A look-up our team did by hand never claims that the government record answered us. */
export const registryPill = (check: RegistryCheck, source: string | null): { label: StringKey; tint: Tint } =>
  check === 'MATCHED' && source === PARIVAHAN_SOURCE ? { label: 'rc_BY_HAND', tint: 'blue' } : { label: `rc_${check}`, tint: registryTint[check] };

interface Props {
  kind: VerificationKind;
  check: RegistryCheck;
  source: string | null;
  checkedAt: string | null;
  details: VehicleRegistryDetails | LicenceRegistryDetails | null;
  /** Calls the API with the driver's consent. */
  start: (body: VerificationConsentBody) => Promise<VerificationStartResult>;
  /** Reload the truck / licence after a result. */
  onResult: () => Promise<void> | void;
}

const POLL_MS = 3000;

/**
 * Step 1 of truck / licence verification: consent, then a government record check through the
 * configured provider. With no provider configured it says so plainly and points to the upload.
 */
export function RecordCheck({ kind, check, source, checkedAt, details, start, onResult }: Props) {
  const { t, lang } = useI18n();
  const cfg = useApi(() => api.verification.config());
  const [agreed, setAgreed] = useState(false);
  const [agreeError, setAgreeError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [waiting, setWaiting] = useState<{ sessionId: string; url: string }>();
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);

  const stopPolling = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = undefined;
  };
  useEffect(() => stopPolling, []);

  const poll = async (sessionId: string) => {
    try {
      const s = await api.verification.session(sessionId);
      if (!s.done) return;
      stopPolling();
      setWaiting(undefined);
      setMessage(s.message ?? undefined);
      await onResult();
    } catch (e) {
      stopPolling();
      setWaiting(undefined);
      setError(errorMessage(e));
    }
  };

  const openProvider = async (url: string) => {
    if (Platform.OS === 'web') window.open(url, '_blank', 'noopener');
    else await Linking.openURL(url);
  };

  const run = async () => {
    if (!agreed) return setAgreeError(t('agreeFirst'));
    if (!cfg.data) return;
    setBusy(true);
    setError(undefined);
    setMessage(undefined);
    try {
      const r = await start({ consent: true, consentVersion: cfg.data.consentVersion, lang });
      if (r.result === 'REDIRECT' && r.redirectUrl && r.sessionId) {
        const sessionId = r.sessionId;
        setWaiting({ sessionId, url: r.redirectUrl });
        await openProvider(r.redirectUrl);
        stopPolling();
        timer.current = setInterval(() => void poll(sessionId), POLL_MS);
      } else {
        setMessage(r.message);
        await onResult();
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      setAgreed(false);
    }
  };

  const provider = cfg.data?.providerLabel ?? '';
  const pill = registryPill(check, source);
  const available = !!cfg.data?.configured && cfg.data.supports.includes(kind);

  return (
    <Card style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
        <AppText variant="h3" style={{ flex: 1 }}>{t(kind === 'VEHICLE_RC' ? 'step1Check' : 'step1Licence')}</AppText>
        <StatusPill label={t(pill.label)} tint={pill.tint} />
      </View>

      {cfg.loading ? null : !available ? (
        <View style={{ gap: space.md }}>
          {check === 'MATCHED' ? null : <Banner icon="info" tint="amber" title={t('checkOffTitle')} message={t('checkOffSub')} />}
          <AppText variant="small" color="textMuted">{t(kind === 'VEHICLE_RC' ? 'parivahanRcSub' : 'parivahanDlSub')}</AppText>
          <Button title={t('openParivahan')} size="md" variant="secondary" iconLeft="external-link" onPress={() => void openProvider(PARIVAHAN_URL)} />
        </View>
      ) : waiting ? (
        <View style={{ gap: space.sm }}>
          <Banner icon="external-link" tint="blue" title={t('waitingProvider', { name: provider })} message={t('waitingProviderSub')} />
          <Button title={t('iAmBack')} onPress={() => void poll(waiting.sessionId)} />
          <Button title={t('openAgain', { name: provider })} variant="secondary" onPress={() => void openProvider(waiting.url)} />
        </View>
      ) : (
        <View style={{ gap: space.md }}>
          <AppText variant="small" color="textMuted">
            {cfg.data?.mode === 'redirect' ? t('checkWithSub', { name: provider }) : ''}
          </AppText>
          <View style={{ padding: space.md, borderRadius: 12, backgroundColor: '#F5F7FB' }}>
            <AppText variant="small">{VERIFICATION_CONSENT_TEXT[kind][lang === 'hi' ? 1 : 0]}</AppText>
          </View>
          <Checkbox checked={agreed} onChange={(v) => { setAgreed(v); setAgreeError(undefined); }} label={t('iAgree')} error={agreeError} />
          <Button title={check === 'NOT_CHECKED' ? t('checkWith', { name: provider }) : t('checkAgain')} iconLeft="shield" loading={busy} onPress={run} />
        </View>
      )}

      {error ? <Banner icon="alert-circle" tint="red" failed title={t('couldNotCheck')} message={error} /> : null}
      {message ? <Banner icon="info" tint={check === 'MATCHED' ? 'blue' : check === 'UNAVAILABLE' ? 'amber' : 'red'} title={message} /> : null}

      {check === 'MATCHED' && details ? <RecordDetails kind={kind} details={details} source={source} checkedAt={checkedAt} /> : null}
    </Card>
  );
}

function RecordDetails({ kind, details, source, checkedAt }: { kind: VerificationKind; details: VehicleRegistryDetails | LicenceRegistryDetails; source: string | null; checkedAt: string | null }) {
  const { t, lang } = useI18n();
  const date = (d: string | null) => (d ? shortDateYear(lang, d) : null);
  const today = new Date().toISOString().slice(0, 10);
  const validity = (d: string | null) => (d ? `${date(d)}${d < today ? ` · ${t('expired')}` : ''}` : null);

  const rows: [StringKey, string | null][] =
    kind === 'VEHICLE_RC'
      ? (() => {
          const v = details as VehicleRegistryDetails;
          return [
            ['f_registrationNumber', v.registrationNumber],
            ['f_registrationDate', date(v.registrationDate)],
            ['f_vehicleClass', v.vehicleClass],
            ['f_vehicleCategory', v.vehicleCategory],
            ['f_manufacturer', v.manufacturer],
            ['f_model', v.model],
            ['f_fuelType', v.fuelType],
            ['f_registrationStatus', v.registrationStatus],
            ['f_insuranceValidUpto', validity(v.insuranceValidUpto)],
            ['f_fitnessValidUpto', validity(v.fitnessValidUpto)],
            ['f_permit', v.permitType ? `${v.permitType}${v.permitValidUpto ? ` · ${validity(v.permitValidUpto)}` : ''}` : null],
          ];
        })()
      : (() => {
          const l = details as LicenceRegistryDetails;
          return [
            ['f_licenceNumber', l.licenceNumber],
            ['f_status', l.status],
            ['f_validFrom', date(l.validFrom)],
            ['f_validUpto', validity(l.validUpto)],
            ['f_transportValidUpto', validity(l.transportValidUpto)],
            ['f_classes', l.classes.length ? l.classes.map((c) => c.code).join(', ') : null],
            ['f_issuingAuthority', l.issuingAuthority],
          ];
        })();

  return (
    <View style={{ gap: space.sm }}>
      {source === PARIVAHAN_SOURCE ? (
        <Banner icon="info" tint="blue" title={t('byHandNote')} message={t('byHandSub', { date: checkedAt ? shortDate(lang, checkedAt) : '' })} />
      ) : (
        <Banner icon="check-circle" tint="green" title={t('recordFoundNote')} message={t('fromRecord', { source: registrySourceLabel(source), date: checkedAt ? shortDate(lang, checkedAt) : '' })} />
      )}
      {/* A check by hand has only the fields our team typed. */}
      {rows.filter(([, v]) => v || source !== PARIVAHAN_SOURCE).map(([k, v]) => (
        <KeyValue key={k} label={t(k)} value={v ?? t('notFromSource')} />
      ))}
    </View>
  );
}

function shortDateYear(lang: 'en' | 'hi', iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
