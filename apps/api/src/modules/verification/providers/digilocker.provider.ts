import { Logger } from '@nestjs/common';
import { XMLParser } from 'fast-xml-parser';
import type { LicenceRegistryDetails, VehicleRegistryDetails, VerificationKind } from '@goodskart/shared-types';
import { config } from '../../../config/config';
import { fullNamesMatch, namesMatch, text, toIsoDate, type CheckOutcome, type CheckSubject, type VerificationProvider } from './provider';

/** DigiLocker document types issued by MoRTH (Vahan / Sarathi), as in the API Setu transport spec. */
const DOCTYPE: Record<VerificationKind, string> = { VEHICLE_RC: 'RVCER', DRIVING_LICENCE: 'DRVLC' };
const STATUS: Record<string, string> = { A: 'Active' };
const TIMEOUT_MS = 15_000;

interface IssuedFile {
  uri: string;
  doctype?: string;
  mime?: string[] | string;
}

type Node = Record<string, unknown>;

/**
 * DigiLocker Authorized Partner API (OAuth 2.0 + PKCE, spec v1.11).
 * The driver signs in on DigiLocker (their Aadhaar / mobile OTP stays on DigiLocker) and approves
 * sharing. We then read only the RC or licence they chose, keep the whitelisted fields, and revoke the token.
 */
export class DigiLockerProvider implements VerificationProvider {
  readonly id = 'digilocker';
  readonly label = 'DigiLocker';
  readonly mode = 'redirect' as const;
  readonly supports: VerificationKind[] = ['VEHICLE_RC', 'DRIVING_LICENCE'];
  private readonly log = new Logger('DigiLocker');
  private readonly cfg = config.verification.digilocker;
  private readonly xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', parseAttributeValue: false, parseTagValue: false });

  isConfigured() {
    return !!(this.cfg.clientId && this.cfg.clientSecret && this.cfg.redirectUri);
  }

  authorizeUrl(sessionId: string, codeChallenge: string) {
    const q = new URLSearchParams({
      response_type: 'code',
      client_id: this.cfg.clientId,
      redirect_uri: this.cfg.redirectUri,
      state: sessionId,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });
    return `${this.cfg.baseUrl}/oauth2/1/authorize?${q}`;
  }

  async complete(subject: CheckSubject, code: string, codeVerifier: string): Promise<CheckOutcome> {
    const fail = (code: string, message: string, result: 'UNAVAILABLE' | 'NOT_FOUND' | 'MISMATCH' = 'UNAVAILABLE'): CheckOutcome => ({ result, kind: subject.kind, code, message });
    let token: string;
    try {
      token = await this.exchange(code, codeVerifier);
    } catch (e) {
      this.log.warn(`token exchange failed: ${(e as Error).message}`);
      return fail('TOKEN_FAILED', 'DigiLocker did not confirm the sign-in. Please try again, or upload the document instead.');
    }
    try {
      const files = await this.issued(token);
      const doctype = DOCTYPE[subject.kind];
      const candidates = files.filter((f) => f.doctype === doctype).slice(0, 5);
      if (!candidates.length) {
        return fail(
          'NOT_IN_DIGILOCKER',
          subject.kind === 'VEHICLE_RC'
            ? 'Your DigiLocker has no vehicle RC. Only the registered owner can fetch an RC there. Upload a photo of the RC instead.'
            : 'Your DigiLocker has no driving licence yet. Open DigiLocker, fetch it from "Ministry of Road Transport and Highways", then try again.',
          'NOT_FOUND',
        );
      }
      for (const f of candidates) {
        const parsed = this.parse(subject, await this.fetchXml(token, f.uri));
        if (parsed) return parsed;
      }
      return fail(
        'NUMBER_NOT_IN_DIGILOCKER',
        subject.kind === 'VEHICLE_RC' ? `No RC for ${subject.number} in your DigiLocker.` : 'The licence in your DigiLocker has a different number.',
        'MISMATCH',
      );
    } catch (e) {
      this.log.warn(`document read failed: ${(e as Error).message}`);
      return fail('READ_FAILED', 'Could not read the document from DigiLocker. Please try again later, or upload it instead.');
    } finally {
      void this.revoke(token);
    }
  }

  /** XML certificate -> whitelisted fields, or null when it is a different number. */
  parse(subject: CheckSubject, xml: string): CheckOutcome | null {
    const root = (this.xml.parse(xml) as Node).Certificate as Node | undefined;
    if (!root) throw new Error('not a DigiLocker certificate');
    const number = String(root.number ?? '').toUpperCase().replace(/[\s-]/g, '');
    if (number !== subject.number) return null;
    const data = (root.CertificateData ?? {}) as Node;
    const holder = text(((root.IssuedTo as Node | undefined)?.Person as Node | undefined)?.name, 120);
    const status = text(root.status, 20);

    if (subject.kind === 'VEHICLE_RC') {
      const reg = (data.VehicleRegistration ?? {}) as Node;
      const v = (reg.Vehicle ?? {}) as Node;
      const ins = (reg.Insurance ?? {}) as Node;
      const details: VehicleRegistryDetails = {
        registrationNumber: number,
        registrationDate: toIsoDate(root.issueDate),
        vehicleClass: text(v.class),
        // Not part of the DigiLocker RC document.
        vehicleCategory: null,
        manufacturer: text(v.make),
        model: text(v.model),
        fuelType: text(v.fuelDesc, 30),
        registrationStatus: status ? (STATUS[status] ?? status) : null,
        insuranceValidUpto: toIsoDate(ins.validTill),
        fitnessValidUpto: toIsoDate(v.fitTill),
        // Permits are a separate Vahan record; the RC document does not carry them.
        permitType: null,
        permitValidUpto: null,
        fullNameMatches: fullNamesMatch(holder, subject.accountName),
      };
      return { result: 'MATCHED', kind: 'VEHICLE_RC', details, message: 'Found in DigiLocker (Vahan record).' };
    }

    const classes = collect(data, (n) => 'abbreviation' in n || 'cov' in n).map((n) => ({
      code: text(n.abbreviation ?? n.cov, 20) ?? '',
      description: text(n.description, 80),
    }));
    const details: LicenceRegistryDetails = {
      licenceNumber: number,
      status: status ? (STATUS[status] ?? status) : null,
      issueDate: toIsoDate(root.issueDate),
      validFrom: toIsoDate(root.validFromDate),
      validUpto: toIsoDate(root.expiryDate),
      transportValidUpto: null,
      classes: classes.filter((c) => c.code),
      issuingAuthority: text(root.issuedAt, 80),
      nameMatches: namesMatch(holder, subject.accountName),
      fullNameMatches: fullNamesMatch(holder, subject.accountName),
    };
    if (details.nameMatches === false) {
      return { result: 'MISMATCH', kind: 'DRIVING_LICENCE', code: 'NAME_MISMATCH', message: 'The name on this licence does not match your Apna Vahaan name. Our team will check it.' };
    }
    return { result: 'MATCHED', kind: 'DRIVING_LICENCE', details, message: 'Found in DigiLocker (Sarathi record).' };
  }

  private async call(path: string, init: RequestInit & { token?: string } = {}) {
    const headers = new Headers(init.headers);
    if (init.token) headers.set('Authorization', `Bearer ${init.token}`);
    const res = await fetch(`${this.cfg.baseUrl}${path}`, { ...init, headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`${path} -> HTTP ${res.status}`);
    return res;
  }

  private async exchange(code: string, codeVerifier: string): Promise<string> {
    const body = new URLSearchParams({
      code,
      grant_type: 'authorization_code',
      client_id: this.cfg.clientId,
      client_secret: this.cfg.clientSecret,
      redirect_uri: this.cfg.redirectUri,
      code_verifier: codeVerifier,
    });
    const res = await this.call('/oauth2/1/token', { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    const json = (await res.json()) as { access_token?: string };
    if (!json.access_token) throw new Error('no access_token');
    return json.access_token;
  }

  private async issued(token: string): Promise<IssuedFile[]> {
    const res = await this.call('/oauth2/2/files/issued', { token });
    const json = (await res.json()) as { items?: IssuedFile[] };
    return Array.isArray(json.items) ? json.items : [];
  }

  private async fetchXml(token: string, uri: string): Promise<string> {
    const res = await this.call(`/oauth2/1/xml/${encodeURIComponent(uri)}`, { token });
    return res.text();
  }

  private async revoke(token: string) {
    try {
      const auth = Buffer.from(`${this.cfg.clientId}:${this.cfg.clientSecret}`).toString('base64');
      await this.call('/oauth2/1/revoke', {
        method: 'POST',
        body: new URLSearchParams({ token, token_type_hint: 'access_token' }),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${auth}` },
      });
    } catch {
      // Best effort: the token expires on its own within the hour, and we never stored it.
    }
  }
}

/** Every object node (depth-first) that passes `test`. */
function collect(node: unknown, test: (n: Node) => boolean, out: Node[] = []): Node[] {
  if (Array.isArray(node)) node.forEach((n) => collect(n, test, out));
  else if (node && typeof node === 'object') {
    const n = node as Node;
    if (test(n)) out.push(n);
    Object.values(n).forEach((v) => collect(v, test, out));
  }
  return out;
}
