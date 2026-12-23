import type { LicenceRegistryDetails, RegistryCheck, VehicleRegistryDetails, VerificationKind } from '@goodskart/shared-types';

/**
 * Outcome of one government record check. `details` is already reduced to the whitelisted
 * fields: a provider must never hand back raw registry data.
 */
export type CheckOutcome =
  | { result: Extract<RegistryCheck, 'MATCHED'>; kind: 'VEHICLE_RC'; details: VehicleRegistryDetails; message: string }
  | { result: Extract<RegistryCheck, 'MATCHED'>; kind: 'DRIVING_LICENCE'; details: LicenceRegistryDetails; message: string }
  | { result: Exclude<RegistryCheck, 'MATCHED' | 'NOT_CHECKED'>; kind: VerificationKind; details?: undefined; message: string; code: string };

export interface CheckSubject {
  kind: VerificationKind;
  /** Normalised registration number or licence number. */
  number: string;
  /** Account name, used only to compare with the record's holder name (never sent to direct providers unless they require it). */
  accountName: string | null;
}

/**
 * An authorised source of Vahan / Sarathi data.
 * - "direct": our server calls the provider with the number (licensed aggregator under its own MoRTH approval).
 * - "redirect": the driver signs in on the provider's own site and approves sharing (DigiLocker OAuth + PKCE).
 *   We never see their Aadhaar number, OTP or DigiLocker password.
 */
export interface VerificationProvider {
  readonly id: string;
  readonly label: string;
  readonly mode: 'direct' | 'redirect';
  readonly supports: VerificationKind[];
  /** False when credentials are missing: the app then treats the provider as not configured. */
  isConfigured(): boolean;
  /** direct mode */
  check?(subject: CheckSubject): Promise<CheckOutcome>;
  /** redirect mode: URL to open for this session. */
  authorizeUrl?(sessionId: string, codeChallenge: string): string;
  /** redirect mode: exchange the code, read the document, revoke the token. */
  complete?(subject: CheckSubject, code: string, codeVerifier: string): Promise<CheckOutcome>;
}

export const notConfigured = (kind: VerificationKind): CheckOutcome => ({
  result: 'UNAVAILABLE',
  kind,
  code: 'NOT_CONFIGURED',
  message: 'Online record check is not switched on yet. Upload the document and our team will check it.',
});

/** "31-12-2030" or "2030-12-31" -> "2030-12-31"; anything else -> null. */
export function toIsoDate(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  let m = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(s);
  if (m) return valid(`${m[3]}-${m[2]}-${m[1]}`);
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return valid(`${m[1]}-${m[2]}-${m[3]}`);
  return null;
}
const valid = (d: string) => (Number.isNaN(Date.parse(`${d}T00:00:00Z`)) ? null : d);

/** Empty strings become null; text is trimmed and capped. */
export function text(v: unknown, max = 80): string | null {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
}

/** For automatic approval: at least two full words must agree, or both names are the same single word. */
export function fullNamesMatch(a: string | null, b: string | null): boolean | null {
  const same = namesMatch(a, b);
  if (!same) return same;
  const count = (s: string | null) => (s ?? '').split(/[^A-Za-z]+/).filter((w) => w.length > 1).length;
  return Math.min(count(a), count(b)) >= 2 || count(a) === count(b);
}

/** Loose name comparison: case, spaces, dots and initials order do not matter. */
export function namesMatch(a: string | null, b: string | null): boolean | null {
  if (!a || !b) return null;
  const words = (s: string) => s.toUpperCase().replace(/[^A-Z\s]/g, ' ').split(/\s+/).filter((w) => w.length > 1).sort();
  const x = words(a);
  const y = words(b);
  if (!x.length || !y.length) return null;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.every((w) => long.includes(w));
}
