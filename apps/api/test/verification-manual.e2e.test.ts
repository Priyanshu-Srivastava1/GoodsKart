/**
 * Verification with NO provider configured (the default): every check goes to manual review,
 * nothing is ever marked verified automatically, and admins approve or reject with a reason.
 */
import './verification-env-none';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import { VERIFICATION_CONSENT_VERSION } from '@goodskart/shared-types';
import { bootApp, expect, fresh, PNG, type CapturingSms } from './helpers';

const P = '/api/v1';
let app: INestApplication;
let sms: CapturingSms;
let http: Awaited<ReturnType<typeof bootApp>>['http'];
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const consent = { consent: true, consentVersion: VERIFICATION_CONSENT_VERSION, lang: 'en' };

before(async () => {
  ({ app, sms, http } = await bootApp());
});
after(async () => {
  await app?.close();
});

async function login(phone: string) {
  await http().post(`${P}/auth/otp/request`).send({ phone }).expect(200);
  return (await http().post(`${P}/auth/otp/verify`).send({ phone, code: sms.codes.get(phone) }).expect(200)).body;
}
async function adminToken() {
  const r = await http().post(`${P}/auth/admin/login`).send({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }).expect(200);
  return r.body.accessToken as string;
}
async function driver(name = 'Ravi Kumar') {
  const s = await login(fresh.phone());
  await http().patch(`${P}/me`).set(bearer(s.accessToken)).send({ name }).expect(200);
  const t = (await http().post(`${P}/me/role`).set(bearer(s.accessToken)).send({ role: 'DRIVER' }).expect(201)).body.accessToken as string;
  const licence = fresh.licence();
  await http().put(`${P}/me/driver-profile`).set(bearer(t)).send({ licenseNumber: licence, baseCity: 'Pune', baseState: 'Maharashtra' }).expect(200);
  const v = (await http().post(`${P}/me/vehicles`).set(bearer(t)).send({ registrationNumber: fresh.reg(), truckType: 'LCV_14FT', capacityTonnes: 4 }).expect(201)).body;
  return { token: t, userId: s.user.id as string, vehicleId: v.id as string, reg: v.registrationNumber as string, licence };
}
const uploadRc = (t: string, vehicleId?: string) => {
  const r = http().post(`${P}/me/documents`).set(bearer(t)).field('type', 'VEHICLE_RC');
  if (vehicleId) r.field('vehicleId', vehicleId);
  return r.attach('file', PNG, { filename: 'rc.png', contentType: 'image/png' });
};

const uploadDl = (t: string) => http().post(`${P}/me/documents`).set(bearer(t)).field('type', 'DRIVING_LICENCE').attach('file', PNG, { filename: 'dl.png', contentType: 'image/png' });

describe('record check without a provider', () => {
  it('reports "not configured" and never exposes secrets', async () => {
    const d = await driver();
    const c = await http().get(`${P}/verification/config`).set(bearer(d.token)).expect(200);
    expect(c.body).toMatchObject({ provider: 'none', configured: false, providerLabel: null, mode: null, supports: [] });
    expect(JSON.stringify(c.body)).not.toMatch(/secret|client/i);
  });

  it('needs consent, then goes to manual review without approving anything', async () => {
    const d = await driver();
    await http().post(`${P}/me/vehicles/${d.vehicleId}/verify`).set(bearer(d.token)).send({}).expect(400);
    await http().post(`${P}/me/vehicles/${d.vehicleId}/verify`).set(bearer(d.token)).send({ ...consent, consentVersion: 'old' }).expect(400);
    const r = await http().post(`${P}/me/vehicles/${d.vehicleId}/verify`).set(bearer(d.token)).send(consent).expect(201);
    expect(r.body.result).toBe('UNAVAILABLE');
    expect(r.body.vehicle).toMatchObject({ registryCheck: 'UNAVAILABLE', registryDetails: null, status: 'PENDING' });

    const l = await http().post(`${P}/me/licence/verify`).set(bearer(d.token)).send(consent).expect(201);
    expect(l.body.result).toBe('UNAVAILABLE');
    expect(l.body.licence).toMatchObject({ registryCheck: 'UNAVAILABLE', registryDetails: null });
    const me = await http().get(`${P}/me`).set(bearer(d.token)).expect(200);
    expect(me.body.driverProfile.kycStatus).toBe('SUBMITTED');
  });

  it('only lets the owner check a truck, and only drivers', async () => {
    const a = await driver();
    const b = await driver();
    await http().post(`${P}/me/vehicles/${a.vehicleId}/verify`).set(bearer(b.token)).send(consent).expect(404);
    await http().post(`${P}/me/vehicles/${a.vehicleId}/verify`).send(consent).expect(401);
    await http().get(`${P}/admin/verification/vehicles`).set(bearer(a.token)).expect(403);
  });
});

describe('manual RC / licence review by admin', () => {
  it('cannot verify a driver without a licence, and says nothing is being checked until one is uploaded', async () => {
    const d = await driver();
    const admin = bearer(await adminToken());
    const verify = () => http().patch(`${P}/admin/users/${d.userId}/kyc`).set(admin).send({ status: 'VERIFIED' });
    const me = async () => (await http().get(`${P}/me`).set(bearer(d.token)).expect(200)).body;
    const pendingKyc = async () => (await http().get(`${P}/admin/overview`).set(admin).expect(200)).body.pendingKyc as number;
    const before = await pendingKyc();

    // An RC is not a licence, and a look-up by hand is not one either.
    await uploadRc(d.token, d.vehicleId).expect(201);
    await http().post(`${P}/admin/users/${d.userId}/licence-check`).set(admin).send({ licenceNumber: d.licence, result: 'MATCHED', status: 'ACTIVE', validUpto: '2030-01-31' }).expect(201);
    expect((await verify().expect(400)).body.code).toBe('NO_LICENCE_EVIDENCE');
    expect(await me()).toMatchObject({ kycStatus: 'SUBMITTED', hasProof: false, driverProfile: { hasProof: false } });
    const notes = await http().get(`${P}/notifications`).set(bearer(d.token)).expect(200);
    expect(JSON.stringify(notes.body)).not.toMatch(/You are verified/);

    // A rejected licence does not count. A new one does.
    const bad = (await uploadDl(d.token).expect(201)).body;
    expect(await me()).toMatchObject({ hasProof: true });
    expect(await pendingKyc()).toBe(before + 1);
    await http().patch(`${P}/admin/documents/${bad.id}`).set(admin).send({ status: 'REJECTED', note: 'Too dark to read' }).expect(200);
    await verify().expect(400);
    const good = (await uploadDl(d.token).expect(201)).body;
    const ok = (await verify().expect(200)).body;
    expect(ok.driverProfile).toMatchObject({ kycStatus: 'VERIFIED', hasProof: true });
    const status = (id: string) => ok.documents.find((x: { id: string }) => x.id === id).status;
    expect([status(bad.id), status(good.id)]).toEqual(['REJECTED', 'APPROVED']);
    // The truck was approved with the driver, and so was its RC.
    expect(ok.documents.find((x: { type: string }) => x.type === 'VEHICLE_RC').status).toBe('APPROVED');
  });

  it('counts only trucks with an RC as "to verify", and approving the truck settles its RC', async () => {
    const d = await driver();
    const admin = bearer(await adminToken());
    const count = async () => (await http().get(`${P}/admin/overview`).set(admin).expect(200)).body.pendingVehicles as number;
    const ready = async () => (await http().get(`${P}/admin/verification/vehicles`).set(admin).query({ evidence: 'ready' }).expect(200)).body.total as number;
    const n = await count();
    expect(n).toBe(await ready());
    await uploadRc(d.token, d.vehicleId).expect(201);
    expect(await count()).toBe(n + 1);
    await http().patch(`${P}/admin/vehicles/${d.vehicleId}`).set(admin).send({ status: 'APPROVED' }).expect(200);
    expect(await count()).toBe(n);
    const rc = async () => (await http().get(`${P}/me/documents`).set(bearer(d.token)).expect(200)).body[0].status;
    expect(await rc()).toBe('APPROVED');
    // A new number is a different truck: the old approval no longer counts.
    await http().patch(`${P}/me/vehicles/${d.vehicleId}`).set(bearer(d.token)).send({ registrationNumber: fresh.reg() }).expect(200);
    expect(await rc()).toBe('PENDING');
  });

  it('requires the RC to name its truck, and logs uploads', async () => {
    const d = await driver();
    await uploadRc(d.token).expect(400);
    await uploadRc(d.token, d.vehicleId).expect(201);
    const lic = await http().get(`${P}/me/licence`).set(bearer(d.token)).expect(200);
    expect(lic.body).toMatchObject({ licenceNumber: d.licence, registryCheck: 'NOT_CHECKED', documents: [] });
  });

  it('pending -> rejected (with reason) -> re-upload -> approved, all in the history', async () => {
    const d = await driver();
    const admin = await adminToken();
    // No evidence yet: approval is refused.
    await http().patch(`${P}/admin/vehicles/${d.vehicleId}`).set(bearer(admin)).send({ status: 'APPROVED' }).expect(400);
    await uploadRc(d.token, d.vehicleId).expect(201);

    const pending = await http().get(`${P}/admin/verification/vehicles`).set(bearer(admin)).query({ search: d.reg }).expect(200);
    expect(pending.body.items).toHaveLength(1);
    expect(pending.body.items[0]).toMatchObject({ vehicle: { id: d.vehicleId, status: 'PENDING' }, driver: { userId: d.userId } });
    expect(pending.body.items[0].rcDocuments).toHaveLength(1);

    await http().patch(`${P}/admin/vehicles/${d.vehicleId}`).set(bearer(admin)).send({ status: 'REJECTED' }).expect(400);
    const rej = await http().patch(`${P}/admin/vehicles/${d.vehicleId}`).set(bearer(admin)).send({ status: 'REJECTED', note: 'RC photo is blurred' }).expect(200);
    expect(rej.body).toMatchObject({ status: 'REJECTED', reviewNote: 'RC photo is blurred' });
    const rejected = await http().get(`${P}/admin/verification/vehicles`).set(bearer(admin)).query({ status: 'REJECTED', search: d.reg }).expect(200);
    expect(rejected.body.items).toHaveLength(1);
    const notes = await http().get(`${P}/notifications`).set(bearer(d.token)).expect(200);
    expect(JSON.stringify(notes.body)).toMatch(/RC photo is blurred/);

    // A new RC upload sends the truck back to the queue.
    await uploadRc(d.token, d.vehicleId).expect(201);
    const v = (await http().get(`${P}/me/vehicles`).set(bearer(d.token)).expect(200)).body[0];
    expect(v.status).toBe('PENDING');
    const ok = await http().patch(`${P}/admin/vehicles/${d.vehicleId}`).set(bearer(admin)).send({ status: 'APPROVED' }).expect(200);
    expect(ok.body).toMatchObject({ status: 'APPROVED', reviewNote: null });

    const h = await http().get(`${P}/admin/verification/history`).set(bearer(admin)).query({ search: d.reg, pageSize: 50 }).expect(200);
    const actions = h.body.items.map((i: { action: string }) => i.action);
    for (const a of ['DOCUMENT_UPLOADED', 'ADMIN_REJECTED', 'ADMIN_APPROVED']) expect(actions.includes(a)).toBe(true);
    const rejEntry = h.body.items.find((i: { action: string }) => i.action === 'ADMIN_REJECTED');
    expect(rejEntry).toMatchObject({ detail: 'RC photo is blurred', user: { id: d.userId } });
    expect(rejEntry.actorName).toBeTruthy();
  });

  it('lists rejected documents with the reason and reviewer, and masks licence numbers in history', async () => {
    const d = await driver();
    const admin = await adminToken();
    const doc = (
      await http().post(`${P}/me/documents`).set(bearer(d.token)).field('type', 'DRIVING_LICENCE').attach('file', PNG, { filename: 'dl.png', contentType: 'image/png' }).expect(201)
    ).body;
    await http().patch(`${P}/admin/documents/${doc.id}`).set(bearer(admin)).send({ status: 'REJECTED' }).expect(400);
    await http().patch(`${P}/admin/documents/${doc.id}`).set(bearer(admin)).send({ status: 'REJECTED', note: 'Licence has expired' }).expect(200);
    const list = await http().get(`${P}/admin/verification/documents`).set(bearer(admin)).query({ type: 'DRIVING_LICENCE', pageSize: 100 }).expect(200);
    const row = list.body.items.find((r: { document: { id: string } }) => r.document.id === doc.id);
    expect(row).toMatchObject({ document: { status: 'REJECTED', reviewNote: 'Licence has expired' }, owner: { userId: d.userId, role: 'DRIVER' } });
    expect(row.reviewerName).toBeTruthy();

    const detail = await http().get(`${P}/admin/users/${d.userId}`).set(bearer(admin)).expect(200);
    expect(detail.body.licence).toMatchObject({ licenceNumber: d.licence });
    const dlEntries = detail.body.verificationHistory.filter((e: { kind: string }) => e.kind === 'DRIVING_LICENCE');
    expect(dlEntries.length).toBeGreaterThan(0);
    for (const e of dlEntries) expect(e.subject).not.toBe(d.licence);
    expect(dlEntries[0].subject).toMatch(/^MH12\*+\d{4}$/);
  });

  it('records a Parivahan look-up, which informs but never approves', async () => {
    const d = await driver();
    const admin = await adminToken();
    const path = `${P}/admin/vehicles/${d.vehicleId}/record-check`;
    const body = { registrationNumber: d.reg, result: 'MATCHED', registrationStatus: 'ACTIVE', insuranceValidUpto: '2027-05-01', fitnessValidUpto: '' };
    await http().post(path).set(bearer(d.token)).send(body).expect(403);
    await http().post(path).set(bearer(admin)).send({ ...body, result: 'UNAVAILABLE' }).expect(400);
    // "Record matches" needs what the record showed: a status alone, or dates alone, are refused.
    await http().post(path).set(bearer(admin)).send({ ...body, insuranceValidUpto: '' }).expect(400);
    await http().post(path).set(bearer(admin)).send({ ...body, registrationStatus: ' ' }).expect(400);
    await http().post(path).set(bearer(admin)).send({ ...body, insuranceValidUpto: '2027-02-31' }).expect(400);
    const other = await http().post(path).set(bearer(admin)).send({ ...body, registrationNumber: fresh.reg() }).expect(409);
    expect(other.body.code).toBe('NUMBER_CHANGED');

    const ok = await http().post(path).set(bearer(admin)).send(body).expect(201);
    expect(ok.body).toMatchObject({
      status: 'PENDING',
      registryCheck: 'MATCHED',
      registrySource: 'parivahan',
      registryDetails: { registrationNumber: d.reg, registrationStatus: 'ACTIVE', insuranceValidUpto: '2027-05-01', fitnessValidUpto: null },
    });
    // The number exists, but that does not show the truck is this driver's: an RC upload is still needed.
    await http().patch(`${P}/admin/vehicles/${d.vehicleId}`).set(bearer(admin)).send({ status: 'APPROVED' }).expect(400);
    await uploadDl(d.token).expect(201);
    await http().patch(`${P}/admin/users/${d.userId}/kyc`).set(bearer(admin)).send({ status: 'VERIFIED' }).expect(200);
    expect((await http().get(`${P}/me/vehicles`).set(bearer(d.token)).expect(200)).body[0].status).toBe('PENDING');

    const h = await http().get(`${P}/admin/verification/history`).set(bearer(admin)).query({ search: d.reg, action: 'CHECK_RESULT' }).expect(200);
    expect(h.body.items).toHaveLength(1);
    expect(h.body.items[0]).toMatchObject({ provider: 'parivahan', result: 'MATCHED', fields: ['registrationNumber', 'registrationStatus', 'insuranceValidUpto'] });
    expect(h.body.items[0].actorName).toBeTruthy();

    // A later look-up that fails clears the stored details.
    const bad = await http().post(path).set(bearer(admin)).send({ registrationNumber: d.reg, result: 'MISMATCH', note: 'Record is for a car' }).expect(201);
    expect(bad.body).toMatchObject({ registryCheck: 'MISMATCH', registryDetails: null });
  });

  it('records a Parivahan look-up for a licence without changing KYC', async () => {
    const d = await driver();
    const admin = await adminToken();
    const path = `${P}/admin/users/${d.userId}/licence-check`;
    await http().post(path).set(bearer(d.token)).send({ licenceNumber: d.licence, result: 'MATCHED' }).expect(403);
    await http().post(path).set(bearer(admin)).send({ licenceNumber: fresh.licence(), result: 'MATCHED', status: 'ACTIVE', validUpto: '2028-01-31' }).expect(409);
    await http().post(path).set(bearer(admin)).send({ licenceNumber: d.licence, result: 'MATCHED', status: 'active' }).expect(400);
    await http().post(path).set(bearer(admin)).send({ licenceNumber: d.licence, result: 'MATCHED', status: 'ACTIVE', transportValidUpto: '2028-01-31' }).expect(201);
    const mine = await http().get(`${P}/me/licence`).set(bearer(d.token)).expect(200);
    expect(mine.body).toMatchObject({ registryCheck: 'MATCHED', registrySource: 'parivahan', registryDetails: { status: 'ACTIVE', validUpto: null, transportValidUpto: '2028-01-31' } });
    const me = await http().get(`${P}/me`).set(bearer(d.token)).expect(200);
    expect(me.body.driverProfile.kycStatus).toBe('SUBMITTED');
    const detail = await http().get(`${P}/admin/users/${d.userId}`).set(bearer(admin)).expect(200);
    const entry = detail.body.verificationHistory.find((e: { action: string }) => e.action === 'CHECK_RESULT');
    expect(entry.subject).toMatch(/^MH12\*+\d{4}$/);
  });

  it('splits the queue by RC upload and approves several trucks at once', async () => {
    const [a, b] = [await driver(), await driver()];
    const admin = await adminToken();
    await uploadRc(a.token, a.vehicleId).expect(201);
    const inQueue = async (reg: string, evidence: string) =>
      (await http().get(`${P}/admin/verification/vehicles`).set(bearer(admin)).query({ search: reg, evidence }).expect(200)).body.total;
    expect([await inQueue(a.reg, 'ready'), await inQueue(a.reg, 'missing'), await inQueue(b.reg, 'ready'), await inQueue(b.reg, 'missing')]).toEqual([1, 0, 0, 1]);

    await http().post(`${P}/admin/vehicles/approve`).set(bearer(a.token)).send({ ids: [a.vehicleId] }).expect(403);
    const r = await http().post(`${P}/admin/vehicles/approve`).set(bearer(admin)).send({ ids: [a.vehicleId, b.vehicleId] }).expect(200);
    expect(r.body).toEqual({ approved: 1, skipped: [{ registrationNumber: b.reg, reason: 'No RC uploaded' }] });
    // A second press changes nothing.
    expect((await http().post(`${P}/admin/vehicles/approve`).set(bearer(admin)).send({ ids: [a.vehicleId] }).expect(200)).body.approved).toBe(0);
  });

  it('verifying a driver approves only trucks that have RC evidence', async () => {
    const d = await driver();
    const token = d.token;
    const second = (await http().post(`${P}/me/vehicles`).set(bearer(token)).send({ registrationNumber: fresh.reg(), truckType: 'MINI_TRUCK', capacityTonnes: 1 }).expect(201)).body;
    await uploadRc(token, d.vehicleId).expect(201);
    await uploadDl(token).expect(201);
    await http().patch(`${P}/admin/users/${d.userId}/kyc`).set(bearer(await adminToken())).send({ status: 'VERIFIED' }).expect(200);
    const vs = (await http().get(`${P}/me/vehicles`).set(bearer(token)).expect(200)).body as { id: string; status: string }[];
    expect(vs.find((v) => v.id === d.vehicleId)!.status).toBe('APPROVED');
    expect(vs.find((v) => v.id === second.id)!.status).toBe('PENDING');
  });

  it('a changed registration number resets the check and the review', async () => {
    const d = await driver();
    await http().post(`${P}/me/vehicles/${d.vehicleId}/verify`).set(bearer(d.token)).send(consent).expect(201);
    const u = await http().patch(`${P}/me/vehicles/${d.vehicleId}`).set(bearer(d.token)).send({ registrationNumber: fresh.reg() }).expect(200);
    expect(u.body).toMatchObject({ registryCheck: 'NOT_CHECKED', status: 'PENDING', registryDetails: null });
  });
});
