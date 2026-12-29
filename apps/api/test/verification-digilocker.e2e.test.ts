/**
 * DigiLocker adapter against a local stub of the Authorized Partner API (spec v1.11).
 * DigiLocker has no public sandbox, so the stub plays DigiLocker: it checks the PKCE verifier,
 * serves an "issued documents" list and certificate XML in the API Setu transport schema
 * (RVCER / DRVLC), and records token revocation. No real person's data is used.
 */
import { STUB_PORT } from './verification-env-digilocker';
import { after, before, describe, it } from 'node:test';
import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { VERIFICATION_CONSENT_VERSION } from '@goodskart/shared-types';
import { bootApp, expect, fresh, type CapturingSms } from './helpers';

const P = '/api/v1';
let app: INestApplication;
let sms: CapturingSms;
let http: Awaited<ReturnType<typeof bootApp>>['http'];
let stub: Server;
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const consent = { consent: true, consentVersion: VERIFICATION_CONSENT_VERSION, lang: 'hi' };

/** What the stub's "DigiLocker account" holds for the next sign-in. */
const account: { challenge?: string; files: { uri: string; doctype: string; xml: string }[] } = { files: [] };
const revoked: string[] = [];

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10).split('-').reverse().join('-');
const rcXml = (reg: string, owner = 'TEST OWNER', fit = '14-03-2027', ins = '31-01-2027') => `<?xml version="1.0" encoding="UTF-8"?>
<Certificate language="99" name="Vehicle Registration" type="RVCER" number="${reg}" issueDate="15-03-2019" issuedAt="Pune" status="A">
  <IssuedBy><Organization name="Ministry of Road Transport and Highways" type="CG"/></IssuedBy>
  <IssuedTo><Person name="${owner}" swd="TEST PARENT" dob="01-01-1980"><Address type="permanent" line1="SHOULD NOT BE STORED" state="Maharashtra"/></Person></IssuedTo>
  <CertificateData>
    <VehicleRegistration financer="SHOULD NOT BE STORED" normsDesc="BHARAT STAGE VI" statusDate="01-12-2026">
      <Vehicle class="Goods Carrier" make="TATA MOTORS LTD" model="LPT 1109" fuelDesc="DIESEL" fitTill="${fit}" chasisNo="SECRETCHASSIS123" engineNo="SECRETENGINE9"/>
      <Insurance companyName="Test Insurance Co" policyNo="POL123" validTill="${ins}"/>
    </VehicleRegistration>
  </CertificateData>
</Certificate>`;

const dlXml = (no: string, name: string, heavy = true) => `<?xml version="1.0" encoding="UTF-8"?>
<Certificate language="99" name="Driving License" type="DRVLC" number="${no}" issueDate="10-02-2015" validFromDate="10-02-2015" expiryDate="09-02-2035" issuedAt="RTO PUNE" status="A">
  <IssuedTo><Person name="${name}" dob="05-06-1990" gender="M"><Address type="present" line1="SHOULD NOT BE STORED"/></Person></IssuedTo>
  <CertificateData>
    <DrivingLicense abbreviation="LMV" description="Light Motor Vehicle" code="NT" issueDate="10-02-2015"/>
${heavy ? '    <DrivingLicense abbreviation="HGMV" description="Heavy Goods Motor Vehicle" code="TR" issueDate="11-03-2018"/>' : ''}
  </CertificateData>
</Certificate>`;

function startStub() {
  return new Promise<void>((resolve) => {
    stub = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        const url = new URL(req.url ?? '/', `http://127.0.0.1:${STUB_PORT}`);
        const form = new URLSearchParams(body);
        const auth = req.headers.authorization ?? '';
        const send = (status: number, data: string, type = 'application/json') => res.writeHead(status, { 'Content-Type': type }).end(data);
        if (url.pathname === '/public/oauth2/1/token' && req.method === 'POST') {
          const verifier = form.get('code_verifier') ?? '';
          const ok =
            form.get('code') === 'good-code' &&
            form.get('client_id') === 'e2e-client' &&
            form.get('client_secret') === 'e2e-secret' &&
            form.get('grant_type') === 'authorization_code' &&
            createHash('sha256').update(verifier).digest('base64url') === account.challenge;
          return ok ? send(200, JSON.stringify({ access_token: 'stub-token', expires_in: 3600, token_type: 'Bearer' })) : send(400, '{"error":"invalid_grant"}');
        }
        if (url.pathname === '/public/oauth2/1/revoke') {
          revoked.push(form.get('token') ?? '');
          return send(200, '{}');
        }
        if (auth !== 'Bearer stub-token') return send(401, '{"error":"invalid_token"}');
        if (url.pathname === '/public/oauth2/2/files/issued') {
          return send(200, JSON.stringify({ items: account.files.map((f) => ({ name: f.doctype, type: 'file', uri: f.uri, doctype: f.doctype, mime: ['application/pdf', 'application/xml'], issuerid: 'in.gov.transport' })) }));
        }
        if (url.pathname.startsWith('/public/oauth2/1/xml/')) {
          const uri = decodeURIComponent(url.pathname.slice('/public/oauth2/1/xml/'.length));
          const f = account.files.find((x) => x.uri === uri);
          return f ? send(200, f.xml, 'application/xml') : send(404, '{}');
        }
        send(404, '{}');
      });
    });
    stub.listen(STUB_PORT, '127.0.0.1', resolve);
  });
}

before(async () => {
  await startStub();
  ({ app, sms, http } = await bootApp());
});
after(async () => {
  await app?.close();
  stub?.close();
});

async function driver(name: string) {
  const phone = fresh.phone();
  await http().post(`${P}/auth/otp/request`).send({ phone }).expect(200);
  const s = (await http().post(`${P}/auth/otp/verify`).send({ phone, code: sms.codes.get(phone) }).expect(200)).body;
  await http().patch(`${P}/me`).set(bearer(s.accessToken)).send({ name }).expect(200);
  const t = (await http().post(`${P}/me/role`).set(bearer(s.accessToken)).send({ role: 'DRIVER' }).expect(201)).body.accessToken as string;
  const licence = fresh.licence();
  await http().put(`${P}/me/driver-profile`).set(bearer(t)).send({ licenseNumber: licence, baseCity: 'Pune', baseState: 'Maharashtra' }).expect(200);
  const v = (await http().post(`${P}/me/vehicles`).set(bearer(t)).send({ registrationNumber: fresh.reg(), truckType: 'TRUCK_19FT', capacityTonnes: 9 }).expect(201)).body;
  return { token: t, userId: s.user.id as string, vehicleId: v.id as string, reg: v.registrationNumber as string, licence };
}

/** Start a check and remember the PKCE challenge the "browser" carries to DigiLocker. */
async function startCheck(path: string, token: string) {
  const r = await http().post(path).set(bearer(token)).send(consent).expect(201);
  expect(r.body.result).toBe('REDIRECT');
  const url = new URL(r.body.redirectUrl);
  expect(url.origin + url.pathname).toBe(`http://127.0.0.1:${STUB_PORT}/public/oauth2/1/authorize`);
  expect(url.searchParams.get('client_id')).toBe('e2e-client');
  expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  expect(url.searchParams.get('state')).toBe(r.body.sessionId);
  expect(url.searchParams.get('client_secret')).toBeNull();
  account.challenge = url.searchParams.get('code_challenge') ?? undefined;
  return r.body.sessionId as string;
}

describe('DigiLocker record check', () => {
  it('advertises DigiLocker without exposing credentials', async () => {
    const d = await driver('Sunil Patil');
    const c = await http().get(`${P}/verification/config`).set(bearer(d.token)).expect(200);
    expect(c.body).toMatchObject({ provider: 'digilocker', providerLabel: 'DigiLocker', configured: true, mode: 'redirect' });
    expect(JSON.stringify(c.body)).not.toMatch(/e2e-secret|e2e-client/);
  });

  it('RC: stores only whitelisted fields, and does not approve a truck owned by someone else', async () => {
    const d = await driver('Sunil Patil');
    const sid = await startCheck(`${P}/me/vehicles/${d.vehicleId}/verify`, d.token);
    account.files = [{ uri: `in.gov.transport-RVCER-${d.reg}`, doctype: 'RVCER', xml: rcXml(d.reg) }];
    revoked.length = 0;

    const cb = await http().get(`${P}/verification/digilocker/callback`).query({ state: sid, code: 'good-code' }).expect(200);
    expect(cb.text).toMatch(/Apna Vahaan/);
    expect(revoked).toEqual(['stub-token']);

    const s = await http().get(`${P}/verification/sessions/${sid}`).set(bearer(d.token)).expect(200);
    expect(s.body).toMatchObject({ done: true, result: 'MATCHED' });

    const v = (await http().get(`${P}/me/vehicles`).set(bearer(d.token)).expect(200)).body[0];
    expect(v).toMatchObject({
      status: 'PENDING',
      registryCheck: 'MATCHED',
      registrySource: 'digilocker',
      registryDetails: {
        registrationNumber: d.reg,
        registrationDate: '2019-03-15',
        vehicleClass: 'Goods Carrier',
        vehicleCategory: null,
        manufacturer: 'TATA MOTORS LTD',
        model: 'LPT 1109',
        fuelType: 'DIESEL',
        registrationStatus: 'Active',
        insuranceValidUpto: '2027-01-31',
        fitnessValidUpto: '2027-03-14',
        permitType: null,
        permitValidUpto: null,
      },
    });
    const raw = JSON.stringify(v);
    for (const secret of ['SECRETCHASSIS123', 'SECRETENGINE9', 'SHOULD NOT BE STORED', 'TEST OWNER', 'POL123']) expect(raw.includes(secret)).toBe(false);

    // Replaying the callback changes nothing.
    await http().get(`${P}/verification/digilocker/callback`).query({ state: sid, code: 'good-code' }).expect(200);
    // Another driver cannot read this session.
    const other = await driver('Someone Else');
    await http().get(`${P}/verification/sessions/${sid}`).set(bearer(other.token)).expect(404);
  });

  it('RC not in the DigiLocker account -> NOT_FOUND, manual upload still possible', async () => {
    const d = await driver('Sunil Patil');
    const sid = await startCheck(`${P}/me/vehicles/${d.vehicleId}/verify`, d.token);
    account.files = [];
    await http().get(`${P}/verification/digilocker/callback`).query({ state: sid, code: 'good-code' }).expect(200);
    const v = (await http().get(`${P}/me/vehicles`).set(bearer(d.token)).expect(200)).body[0];
    expect(v).toMatchObject({ registryCheck: 'NOT_FOUND', registryDetails: null, status: 'PENDING' });
  });

  it('a wrong PKCE verifier or a cancelled sign-in stores nothing', async () => {
    const d = await driver('Sunil Patil');
    const sid = await startCheck(`${P}/me/vehicles/${d.vehicleId}/verify`, d.token);
    account.challenge = 'not-the-right-challenge';
    await http().get(`${P}/verification/digilocker/callback`).query({ state: sid, code: 'good-code' }).expect(200);
    let v = (await http().get(`${P}/me/vehicles`).set(bearer(d.token)).expect(200)).body[0];
    expect(v.registryCheck).toBe('UNAVAILABLE');

    const sid2 = await startCheck(`${P}/me/vehicles/${d.vehicleId}/verify`, d.token);
    await http().get(`${P}/verification/digilocker/callback`).query({ state: sid2, error: 'access_denied' }).expect(200);
    const s = await http().get(`${P}/verification/sessions/${sid2}`).set(bearer(d.token)).expect(200);
    expect(s.body).toMatchObject({ done: true, result: null });
    v = (await http().get(`${P}/me/vehicles`).set(bearer(d.token)).expect(200)).body[0];
    expect(v.registryCheck).toBe('UNAVAILABLE');
    // Unknown state is ignored safely.
    await http().get(`${P}/verification/digilocker/callback`).query({ state: 'not-a-uuid', code: 'good-code' }).expect(200);
  });

  it('licence: classes and validity, name compared but never stored; another name -> MISMATCH', async () => {
    const d = await driver('Sunil R Patil');
    let sid = await startCheck(`${P}/me/licence/verify`, d.token);
    account.files = [{ uri: `in.gov.transport-DRVLC-${d.licence}`, doctype: 'DRVLC', xml: dlXml(d.licence, 'SUNIL PATIL') }];
    await http().get(`${P}/verification/digilocker/callback`).query({ state: sid, code: 'good-code' }).expect(200);
    const lic = (await http().get(`${P}/me/licence`).set(bearer(d.token)).expect(200)).body;
    expect(lic).toMatchObject({
      registryCheck: 'MATCHED',
      registryDetails: {
        licenceNumber: d.licence,
        status: 'Active',
        validFrom: '2015-02-10',
        validUpto: '2035-02-09',
        classes: [
          { code: 'LMV', description: 'Light Motor Vehicle' },
          { code: 'HGMV', description: 'Heavy Goods Motor Vehicle' },
        ],
        issuingAuthority: 'RTO PUNE',
        nameMatches: true,
      },
    });
    expect(JSON.stringify(lic).includes('1990')).toBe(false);
    const me = (await http().get(`${P}/me`).set(bearer(d.token)).expect(200)).body;
    // Active, in date, right class and the driver's full name: verified without an admin.
    expect(me.driverProfile.kycStatus).toBe('VERIFIED');

    sid = await startCheck(`${P}/me/licence/verify`, d.token);
    account.files = [{ uri: `in.gov.transport-DRVLC-${d.licence}`, doctype: 'DRVLC', xml: dlXml(d.licence, 'MOHAN DAS') }];
    await http().get(`${P}/verification/digilocker/callback`).query({ state: sid, code: 'good-code' }).expect(200);
    const lic2 = (await http().get(`${P}/me/licence`).set(bearer(d.token)).expect(200)).body;
    expect(lic2).toMatchObject({ registryCheck: 'MISMATCH', registryDetails: null });
  });

  /** Share one document from the stub DigiLocker and return the message the driver sees. */
  async function share(d: Awaited<ReturnType<typeof driver>>, kind: 'rc' | 'dl', xml: string) {
    const sid = await startCheck(kind === 'rc' ? `${P}/me/vehicles/${d.vehicleId}/verify` : `${P}/me/licence/verify`, d.token);
    account.files = [{ uri: `doc-${sid}`, doctype: kind === 'rc' ? 'RVCER' : 'DRVLC', xml }];
    await http().get(`${P}/verification/digilocker/callback`).query({ state: sid, code: 'good-code' }).expect(200);
    return (await http().get(`${P}/verification/sessions/${sid}`).set(bearer(d.token)).expect(200)).body.message as string;
  }
  const truck = async (d: { token: string }) => (await http().get(`${P}/me/vehicles`).set(bearer(d.token)).expect(200)).body[0];
  const goodRc = (d: { reg: string }, owner = 'SUNIL PATIL') => rcXml(d.reg, owner, inDays(300), inDays(200));

  it('approves the driver and truck by itself when everything matches, in either order', async () => {
    for (const order of [['dl', 'rc'], ['rc', 'dl']] as const) {
      const d = await driver('Sunil Patil');
      const docs = { rc: goodRc(d), dl: dlXml(d.licence, 'SUNIL PATIL') };
      await share(d, order[0], docs[order[0]]);
      expect((await truck(d)).status).toBe('PENDING');
      await share(d, order[1], docs[order[1]]);
      expect((await truck(d)).status).toBe('APPROVED');
      const admin = (await http().post(`${P}/auth/admin/login`).send({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }).expect(200)).body.accessToken;
      const h = await http().get(`${P}/admin/verification/history`).set(bearer(admin)).query({ search: d.reg, action: 'AUTO_APPROVED' }).expect(200);
      expect(h.body.items).toHaveLength(1);
      expect(h.body.items[0].actorName).toBeNull();
      // Size decides the licence class needed, so changing it sends the truck back.
      const u = await http().patch(`${P}/me/vehicles/${d.vehicleId}`).set(bearer(d.token)).send({ capacityTonnes: 25 }).expect(200);
      expect(u.body.status).toBe('PENDING');
    }
  });

  it('sends anything doubtful to an admin, with the reason', async () => {
    const admin = (await http().post(`${P}/auth/admin/login`).send({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }).expect(200)).body.accessToken;
    const cases: [string, (d: { reg: string }) => string, boolean, RegExp][] = [
      ['owner is someone else', (d) => goodRc(d, 'MOHAN DAS'), true, /owner on the RC/],
      ['only the first name agrees', (d) => goodRc(d, 'SUNIL'), true, /owner on the RC/],
      ['fitness expired', (d) => rcXml(d.reg, 'SUNIL PATIL', inDays(-2), inDays(90)), true, /Fitness has expired/],
      ['insurance expired', (d) => rcXml(d.reg, 'SUNIL PATIL', inDays(90), inDays(-2)), true, /Insurance has expired/],
      ['a car', (d) => goodRc(d).replace('Goods Carrier', 'Motor Car'), true, /goods vehicle/],
      ['light licence, 9 tonne truck', (d) => goodRc(d), false, /licence class/],
    ];
    for (const [, rc, heavy, reason] of cases) {
      const d = await driver('Sunil Patil');
      await share(d, 'dl', dlXml(d.licence, 'SUNIL PATIL', heavy));
      expect(await share(d, 'rc', rc(d))).toMatch(reason);
      expect((await truck(d)).status).toBe('PENDING');
      const q = await http().get(`${P}/admin/verification/vehicles`).set(bearer(admin)).query({ search: d.reg, evidence: 'ready' }).expect(200);
      expect(q.body.items[0].autoReasons.join(' ')).toMatch(reason);
    }
  });

  it('never overrules an admin, and a new name needs new records', async () => {
    const admin = (await http().post(`${P}/auth/admin/login`).send({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }).expect(200)).body.accessToken;
    const d = await driver('Sunil Patil');
    await http().patch(`${P}/admin/vehicles/${d.vehicleId}`).set(bearer(admin)).send({ status: 'REJECTED', note: 'Fake plate' }).expect(200);
    await share(d, 'dl', dlXml(d.licence, 'SUNIL PATIL'));
    await share(d, 'rc', goodRc(d));
    expect((await truck(d)).status).toBe('REJECTED');

    const e = await driver('Sunil Patil');
    await share(e, 'dl', dlXml(e.licence, 'SUNIL PATIL'));
    await http().patch(`${P}/me`).set(bearer(e.token)).send({ name: 'Mohan Das' }).expect(200);
    await share(e, 'rc', goodRc(e, 'MOHAN DAS'));
    expect((await truck(e)).status).toBe('PENDING');
  });

  it('logs consent, start and result for the admin history', async () => {
    const d = await driver('Sunil Patil');
    const sid = await startCheck(`${P}/me/vehicles/${d.vehicleId}/verify`, d.token);
    account.files = [{ uri: `in.gov.transport-RVCER-${d.reg}`, doctype: 'RVCER', xml: rcXml(d.reg) }];
    await http().get(`${P}/verification/digilocker/callback`).query({ state: sid, code: 'good-code' }).expect(200);
    const admin = (await http().post(`${P}/auth/admin/login`).send({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }).expect(200)).body.accessToken;
    const h = await http().get(`${P}/admin/verification/history`).set(bearer(admin)).query({ search: d.reg }).expect(200);
    const actions = h.body.items.map((i: { action: string }) => i.action).reverse();
    expect(actions).toEqual(['CONSENT_GIVEN', 'CHECK_STARTED', 'CHECK_RESULT']);
    const result = h.body.items[0];
    expect(result).toMatchObject({ provider: 'digilocker', result: 'MATCHED' });
    expect(result.fields.includes('manufacturer')).toBe(true);
  });
});
