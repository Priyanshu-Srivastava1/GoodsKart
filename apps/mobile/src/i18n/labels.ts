import type { BookingStatus, InviteStatus, KycStatus, LoadStatus, TruckType } from '@goodskart/shared-types';
import type { Lang, T } from './index';
import { STRINGS, type StringKey } from './strings';

const has = (k: string): k is StringKey => k in STRINGS;

export const truckLabel = (t: T, type: TruckType | null | undefined) => (type ? t(`tt_${type}`) : t('anyTruck'));
export const bookingStatusText = (t: T, s: BookingStatus) => t(`st_${s}`);
export const loadStatusText = (t: T, s: LoadStatus) => t(`ls_${s}`);
/** Nothing uploaded yet: nobody is checking anything, so it does not say "Being checked". */
export const kycText = (t: T, s: KycStatus, hasProof?: boolean) => t(s === 'SUBMITTED' && hasProof === false ? 'kyc_NOT_STARTED' : `kyc_${s}`);
export const inviteText = (t: T, s: InviteStatus) => t(`inv_${s}`);
/** Goods category stored in English in the database; shown translated when we know it. */
export const categoryText = (t: T, value: string) => (has(`gc_${value}`) ? t(`gc_${value}` as StringKey) : value);
export const tonnes = (t: T, n: number) => t('tonnes', { n: String(n) });

export const locale = (lang: Lang) => (lang === 'hi' ? 'hi-IN' : 'en-IN');

/** "12 Dec" in the app language. */
export function shortDate(lang: Lang, d: string) {
  const date = new Date(d.length === 10 ? `${d}T00:00:00` : d);
  return date.toLocaleDateString(locale(lang), { day: 'numeric', month: 'short' });
}

export function dayLabel(t: T, lang: Lang, iso: string, today: string, tomorrow: string) {
  if (iso === today) return t('today');
  if (iso === tomorrow) return t('tomorrow');
  return shortDate(lang, iso);
}

export function timeAgo(t: T, iso: string | null | undefined) {
  if (!iso) return '';
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 2) return t('justNow');
  if (mins < 60) return t('minutesAgo', { n: mins });
  return t('hoursAgo', { n: Math.round(mins / 60) });
}

export function etaText(t: T, minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? t('etaHm', { h, m }) : t('etaM', { m });
}
