import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import { bootApp, expect, fresh, PNG, type CapturingSms } from './helpers';
import { PrismaService } from '../src/prisma/prisma.service';
import { config } from '../src/config/config';
import { FirebaseGoogleService } from '../src/modules/auth/firebase-google.service';
import { FirebasePhoneService } from '../src/modules/auth/firebase-phone.service';

const P = '/api/v1';
let app: INestApplication;
let sms: CapturingSms;
let http: Awaited<ReturnType<typeof bootApp>>['http'];

before(async () => {
  ({ app, sms, http } = await bootApp());
});
after(async () => {
  await app?.close();
});

const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

async function otpLogin(phone: string) {
  await http().post(`${P}/auth/otp/request`).send({ phone }).expect(200);
  const code = sms.codes.get(phone)!;
  const res = await http().post(`${P}/auth/otp/verify`).send({ phone, code }).expect(200);
  return res.body;
}

describe('registration + OTP login', () => {
  it('disables all local OTP routes in production', async () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      for (const path of ['otp/request', 'otp/verify', 'register']) {
        await http().post(`${P}/auth/${path}`).send({}).expect(404);
      }
    } finally {
      process.env.NODE_ENV = previous;
    }
  });

  it('opens the same GoodsKart account on repeated Firebase phone sign-ins', async (t) => {
    const phone = fresh.phone();
    t.mock.method(app.get(FirebasePhoneService), 'verify', async () => phone);
    const login = () => http().post(`${P}/auth/firebase/phone`).send({ idToken: 'firebase-test-token' }).expect(200);
    const first = (await login()).body;
    expect(first.user.phone).toBe(phone);
    expect(first.needsOnboarding).toBe(true);
    expect((await login()).body.user.id).toBe(first.user.id);
    await http().get(`${P}/me`).set(bearer(first.accessToken)).expect(200);
    await http().post(`${P}/auth/firebase/phone`).send({ idToken: 'firebase-test-token', phone: fresh.phone() }).expect(400);
  });

  it('opens the admin account only for the approved Google account', async (t) => {
    const before = { ...config.admin };
    t.after(() => Object.assign(config.admin, before));
    const prisma = app.get(PrismaService);
    const google = t.mock.method(app.get(FirebaseGoogleService), 'verify', async () => 'owner@example.com');
    const login = (status: number) => http().post(`${P}/auth/admin/google`).send({ idToken: 'firebase-test-token' }).expect(status);

    config.admin.googleEmail = '';
    expect((await login(403)).body.code).toBe('GOOGLE_NOT_SET_UP');

    config.admin.googleEmail = 'owner@example.com';
    const session = (await login(200)).body;
    expect(session.user.email).toBe(before.email);
    await http().get(`${P}/admin/overview`).set(bearer(session.accessToken)).expect(200);

    // Any other Google account is refused, even one with the admin's own email, and no account is made for it.
    for (const email of [`stranger-${fresh.phone()}@example.com`, before.email]) {
      google.mock.mockImplementation(async () => email);
      const users = await prisma.user.count();
      expect((await login(403)).body.code).toBe('NOT_ALLOWED');
      expect(await prisma.user.count()).toBe(users);
    }

    // The account behind ADMIN_EMAIL must really be an admin.
    const phone = fresh.phone();
    const plain = `plain-${phone}@example.com`;
    await prisma.user.create({ data: { phone, email: plain } });
    google.mock.mockImplementation(async () => 'owner@example.com');
    config.admin.email = plain;
    expect((await login(403)).body.code).toBe('NOT_ALLOWED');
  });

  it('registers a new user only after the OTP is verified', async () => {
    const phone = fresh.phone();
    const email = `e2e+${phone}@example.com`;
    const reg = await http().post(`${P}/auth/register`).send({ name: 'Asha Rao', phone, email, acceptTerms: true }).expect(200);
    expect(reg.body.expiresInSeconds).toBeGreaterThan(0);
    const prisma = app.get(PrismaService);
    expect(await prisma.user.findUnique({ where: { phone } })).toBeNull();

    // Wrong code is rejected and counted
    await http().post(`${P}/auth/otp/verify`).send({ phone, code: '000000' === sms.codes.get(phone) ? '111111' : '000000' }).expect(400);

    const s = await http().post(`${P}/auth/otp/verify`).send({ phone, code: sms.codes.get(phone) }).expect(200);
    expect(s.body.user).toMatchObject({ phone, name: 'Asha Rao', email, roles: [] });
    expect(s.body.needsOnboarding).toBe(true);
    expect(s.body.accessToken).toBeTruthy();
    expect(s.body.refreshToken).toBeTruthy();

    // The same code cannot be used twice
    await http().post(`${P}/auth/otp/verify`).send({ phone, code: sms.codes.get(phone) }).expect(400);
    // Persisted in Postgres
    const row = await prisma.user.findUnique({ where: { phone } });
    expect(row?.phoneVerified).toBe(true);
  });

  it('rejects requests without a valid token', async () => {
    await http().get(`${P}/me`).expect(401);
    await http().get(`${P}/me`).set(bearer('not-a-jwt')).expect(401);
  });

  it('enforces the resend cooldown', async () => {
    const phone = fresh.phone();
    await http().post(`${P}/auth/otp/request`).send({ phone }).expect(200);
    await http().post(`${P}/auth/otp/request`).send({ phone }).expect(429);
  });
});

describe('password sign-up and sign-in', () => {
  const password = 'truck-wala-77';
  const signUp = (phone: string, status = 200, pw = password) => http().post(`${P}/auth/password/sign-up`).send({ name: 'Ravi Kumar', phone, password: pw }).expect(status);
  const signIn = (phone: string, pw: string, status = 200) => http().post(`${P}/auth/password/sign-in`).send({ phone, password: pw }).expect(status);
  const change = (token: string, body: object, status = 204) => http().post(`${P}/me/password`).set(bearer(token)).send(body).expect(status);
  const refresh = (refreshToken: string, status: number) => http().post(`${P}/auth/refresh`).send({ refreshToken }).expect(status);
  const codeFor = async (phone: string) => {
    await http().post(`${P}/auth/otp/request`).send({ phone }).expect(200);
    return sms.codes.get(phone)!;
  };

  it('creates an account without an SMS and signs in again with the password', async () => {
    const phone = fresh.phone();
    const s = (await signUp(phone)).body;
    expect(s.user).toMatchObject({ phone, name: 'Ravi Kumar', roles: [], hasPassword: true });
    expect(s.needsOnboarding).toBe(true);
    expect(JSON.stringify(s)).not.toMatch(/scrypt|passwordHash/);
    const row = await app.get(PrismaService).user.findUnique({ where: { phone }, include: { notifications: true } });
    expect(row?.phoneVerified).toBe(false);
    expect(row?.passwordHash).toMatch(/^scrypt\$/);
    expect(row?.notifications).toHaveLength(1);

    expect((await signIn(`+91 ${phone}`, password)).body.user.id).toBe(s.user.id);
    expect((await signIn(phone, 'wrong-password', 401)).body.code).toBe('BAD_CREDENTIALS');
    // A number with no account gets the same answer as a wrong password.
    expect((await signIn(fresh.phone(), password, 401)).body.code).toBe('BAD_CREDENTIALS');
  });

  it('never takes over an existing account', async () => {
    const phone = fresh.phone();
    const s = await otpLogin(phone);
    expect(s.user.hasPassword).toBe(false);
    expect((await signUp(phone, 409)).body.code).toBe('PHONE_TAKEN');
    await signIn(phone, password, 401);

    const twice = fresh.phone();
    const both = await Promise.all([1, 2].map(() => http().post(`${P}/auth/password/sign-up`).send({ name: 'Ravi Kumar', phone: twice, password })));
    expect(both.map((r) => r.status).sort().join()).toBe('200,409');
  });

  it('refuses weak passwords', async () => {
    const phone = fresh.phone();
    for (const pw of ['short7', '11111111', '12345678', 'password123', phone, `+91${phone}`]) await signUp(phone, 400, pw);
  });

  it('limits wrong guesses', async () => {
    const phone = fresh.phone();
    await signUp(phone);
    for (let i = 0; i < 5; i++) await signIn(phone, `wrong-guess-${i}`, 401);
    expect((await signIn(phone, password, 429)).body.code).toBe('TOO_MANY_ATTEMPTS');
  });

  it('changes the password and signs out other devices', async () => {
    const phone = fresh.phone();
    const here = (await signUp(phone)).body;
    const other = (await signIn(phone, password)).body;
    expect((await change(here.accessToken, { newPassword: 'new-truck-88' }, 400)).body.code).toBe('WRONG_PASSWORD');
    await change(here.accessToken, { currentPassword: password, newPassword: 'new-truck-88' });
    await refresh(other.refreshToken, 401);
    await refresh(here.refreshToken, 200);
    await signIn(phone, password, 401);
    await signIn(phone, 'new-truck-88');
    // The signed-out device can't use the minutes left on its access token to get back in.
    await change(other.accessToken, { currentPassword: 'new-truck-88', newPassword: 'taken-over-99' }, 401);
    await http().post(`${P}/me/role`).set(bearer(other.accessToken)).send({ role: 'DRIVER' }).expect(401);
  });

  it('lets an SMS-only account create a password', async () => {
    const phone = fresh.phone();
    const s = await otpLogin(phone);
    await change(s.accessToken, { newPassword: password });
    await signIn(phone, password);
    // The number was already proven, so signing in with a code later keeps the password.
    await app.get(PrismaService).otpChallenge.deleteMany({ where: { phone } });
    await otpLogin(phone);
    await signIn(phone, password);
  });

  it('resets a forgotten password with a code', async () => {
    const phone = fresh.phone();
    const old = (await signUp(phone)).body;
    const code = await codeFor(phone);
    const s = await http().post(`${P}/auth/otp/verify`).send({ phone, code, newPassword: 'fresh-start-55' }).expect(200);
    expect(s.body.user).toMatchObject({ id: old.user.id, hasPassword: true });
    await refresh(old.refreshToken, 401);
    await signIn(phone, password, 401);
    await signIn(phone, 'fresh-start-55');
  });

  it('gives the number back to its real owner', async () => {
    const phone = fresh.phone();
    const stranger = (await signUp(phone)).body;
    const owner = await otpLogin(phone);
    expect(owner.user).toMatchObject({ id: stranger.user.id, hasPassword: false });
    await signIn(phone, password, 401);
    await refresh(stranger.refreshToken, 401);
    await change(stranger.accessToken, { newPassword: 'still-here-123' }, 401);
    await change(owner.accessToken, { newPassword: 'owner-pass-123' });
    await signIn(phone, 'owner-pass-123');
  });

  it('keeps staff accounts out', async (t) => {
    const phone = fresh.phone();
    const s = (await signUp(phone)).body;
    await app.get(PrismaService).userRole.create({ data: { userId: s.user.id, role: 'ADMIN' } });
    await signIn(phone, password, 401);
    await change(s.accessToken, { currentPassword: password, newPassword: 'new-truck-88' }, 403);
    t.mock.method(app.get(FirebasePhoneService), 'verify', async () => phone);
    await http().post(`${P}/auth/firebase/phone`).send({ idToken: 'firebase-test-token', newPassword: 'new-truck-88' }).expect(403);
  });
});

describe('Google sign-in for drivers and suppliers', () => {
  let who = { id: '', email: '', name: 'Meena Devi' as string | undefined };
  const person = () => ({ id: `g-${fresh.phone()}`, email: `g-${fresh.phone()}@example.com`, name: 'Meena Devi' });
  const google = (status = 200) => http().post(`${P}/auth/google`).send({ idToken: 'firebase-test-token' }).expect(status);
  const connect = (token: string, status = 200) => http().post(`${P}/me/google`).set(bearer(token)).send({ idToken: 'firebase-test-token' }).expect(status);
  const patch = (token: string, body: object, status = 200) => http().patch(`${P}/me`).set(bearer(token)).send(body).expect(status);
  const role = (token: string, status: number) => http().post(`${P}/me/role`).set(bearer(token)).send({ role: 'SUPPLIER' }).expect(status);
  before(() => {
    app.get(FirebaseGoogleService).identify = async () => who;
  });

  it('makes one account, asks for a number before a role, and opens it again', async () => {
    who = person();
    const s = (await google()).body;
    expect(s.user).toMatchObject({ phone: null, name: 'Meena Devi', email: who.email, hasGoogle: true, hasPassword: false, roles: [] });
    expect(s.needsOnboarding).toBe(true);
    expect((await role(s.accessToken, 400)).body.code).toBe('PHONE_REQUIRED');
    const phone = fresh.phone();
    expect((await patch(s.accessToken, { phone })).body.phone).toBe(phone);
    await role(s.accessToken, 201);
    expect((await patch(s.accessToken, { phone: fresh.phone() }, 409)).body.code).toBe('PHONE_SET');
    const again = (await google()).body;
    expect(again.user.id).toBe(s.user.id);
    expect(again.user.roles.join()).toBe('SUPPLIER');
  });

  it('never opens an account because of its email or number', async () => {
    who = person();
    const victim = await otpLogin(fresh.phone());
    await patch(victim.accessToken, { email: who.email });
    const s = (await google()).body;
    expect(s.user.id).not.toBe(victim.user.id);
    expect(s.user.email).toBeNull();
    expect((await patch(s.accessToken, { phone: victim.user.phone }, 409)).body.code).toBe('PHONE_TAKEN');
  });

  it('never gives admin access', async () => {
    who = { ...person(), email: config.admin.email };
    const s = (await google()).body;
    expect(s.user).toMatchObject({ roles: [], email: null });
    await http().get(`${P}/admin/overview`).set(bearer(s.accessToken)).expect(403);
    // Even if such an account were made staff, this way in stays closed.
    await app.get(PrismaService).userRole.create({ data: { userId: s.user.id, role: 'ADMIN' } });
    await google(403);
    who = person();
    await connect(s.accessToken, 403);
  });

  it('connects Google to an existing account, replacing only an empty one', async () => {
    who = person();
    const empty = (await google()).body;
    const mine = await otpLogin(fresh.phone());
    expect((await connect(mine.accessToken)).body.hasGoogle).toBe(true);
    expect((await google()).body.user.id).toBe(mine.user.id);
    expect(await app.get(PrismaService).user.findUnique({ where: { id: empty.user.id } })).toBeNull();

    const other = await otpLogin(fresh.phone());
    expect((await connect(other.accessToken, 409)).body.code).toBe('GOOGLE_TAKEN');
    who = person();
    expect((await connect(mine.accessToken, 409)).body.code).toBe('GOOGLE_SET');
  });

  it('gives an unproven number back to its real owner', async () => {
    who = person();
    const stranger = (await google()).body;
    const phone = fresh.phone();
    await patch(stranger.accessToken, { phone });
    const owner = await otpLogin(phone);
    expect(owner.user).toMatchObject({ id: stranger.user.id, hasGoogle: false });
    await http().post(`${P}/auth/refresh`).send({ refreshToken: stranger.refreshToken }).expect(401);
    await connect(stranger.accessToken, 401);
    expect((await google()).body.user.id).not.toBe(owner.user.id);
  });

  it('keeps Google connected once the number is proven', async () => {
    who = person();
    const phone = fresh.phone();
    const s = await otpLogin(phone);
    await connect(s.accessToken);
    await app.get(PrismaService).otpChallenge.deleteMany({ where: { phone } });
    expect((await otpLogin(phone)).user.hasGoogle).toBe(true);
  });
});

describe('refresh tokens', () => {
  it('rotates, detects reuse and revokes the family, and logs out', async () => {
    const s = await otpLogin(fresh.phone());
    const r1 = await http().post(`${P}/auth/refresh`).send({ refreshToken: s.refreshToken }).expect(200);
    expect(r1.body.refreshToken).not.toBe(s.refreshToken);
    await http().get(`${P}/me`).set(bearer(r1.body.accessToken)).expect(200);

    // Re-using the old token is treated as theft: whole family revoked
    await http().post(`${P}/auth/refresh`).send({ refreshToken: s.refreshToken }).expect(401);
    await http().post(`${P}/auth/refresh`).send({ refreshToken: r1.body.refreshToken }).expect(401);

    const s2 = await otpLogin(fresh.phone());
    await http().post(`${P}/auth/logout`).send({ refreshToken: s2.refreshToken }).expect(204);
    await http().post(`${P}/auth/refresh`).send({ refreshToken: s2.refreshToken }).expect(401);
  });
});

describe('supplier flow', () => {
  it('selects role, creates profile + address, and RBAC blocks driver routes', async () => {
    const s = await otpLogin(fresh.phone());
    const role = await http().post(`${P}/me/role`).set(bearer(s.accessToken)).send({ role: 'SUPPLIER' }).expect(201);
    expect(role.body.user.roles).toEqual(['SUPPLIER']);
    expect(role.body.needsOnboarding).toBe(true);
    const t = role.body.accessToken as string;

    await http().post(`${P}/me/role`).set(bearer(t)).send({ role: 'DRIVER' }).expect(409);
    await http().get(`${P}/me/driver-profile`).set(bearer(t)).expect(403);
    await http().get(`${P}/admin/overview`).set(bearer(t)).expect(403);

    await http().put(`${P}/me/supplier-profile`).set(bearer(t)).send({ businessName: 'Rao Textiles (e2e)', goodsCategory: 'Textiles' }).expect(200);
    await http()
      .post(`${P}/me/addresses`)
      .set(bearer(t))
      .send({ label: 'Warehouse', line1: '12 MG Road', city: 'Pune', state: 'Maharashtra', pincode: '411001', lat: 18.52, lng: 73.85 })
      .expect(201);

    const me = await http().get(`${P}/me`).set(bearer(t)).expect(200);
    expect(me.body.supplierProfile).toMatchObject({ businessName: 'Rao Textiles (e2e)', kycStatus: 'SUBMITTED' });
    const addrs = await http().get(`${P}/me/addresses`).set(bearer(t)).expect(200);
    expect(addrs.body).toHaveLength(1);
    expect(addrs.body[0]).toMatchObject({ isDefault: true, location: { lat: 18.52, lng: 73.85 } });
    await http().get(`${P}/me/supplier/home`).set(bearer(t)).expect(200);
  });
});

describe('driver flow + admin review', () => {
  it('creates a driver with vehicle and document, admin verifies KYC', async () => {
    const s = await otpLogin(fresh.phone());
    const t = (await http().post(`${P}/me/role`).set(bearer(s.accessToken)).send({ role: 'DRIVER' }).expect(201)).body.accessToken;

    await http().patch(`${P}/me/driver/status`).set(bearer(t)).send({ isOnline: true }).expect(403);
    await http()
      .put(`${P}/me/driver-profile`)
      .set(bearer(t))
      .send({ licenseNumber: fresh.licence(), licenseExpiry: '2032-05-01', baseCity: 'Nagpur', baseState: 'Maharashtra' })
      .expect(200);
    const reg = fresh.reg();
    const v = await http().post(`${P}/me/vehicles`).set(bearer(t)).send({ registrationNumber: reg, truckType: 'TRUCK_19FT', capacityTonnes: 9 }).expect(201);
    expect(v.body).toMatchObject({ registrationNumber: reg, isPrimary: true, status: 'PENDING' });
    // Duplicate registration is a 409 with a clear message
    await http().post(`${P}/me/vehicles`).set(bearer(t)).send({ registrationNumber: reg, truckType: 'TRUCK_19FT', capacityTonnes: 9 }).expect(409);

    const doc = await http()
      .post(`${P}/me/documents`)
      .set(bearer(t))
      .field('type', 'DRIVING_LICENCE')
      .attach('file', PNG, { filename: 'licence.png', contentType: 'image/png' })
      .expect(201);
    expect(doc.body).toMatchObject({ type: 'DRIVING_LICENCE', status: 'PENDING', mimeType: 'image/png' });
    // A non-image disguised as PNG is refused
    await http()
      .post(`${P}/me/documents`)
      .set(bearer(t))
      .field('type', 'PAN_CARD')
      .attach('file', Buffer.from('not really a png'), { filename: 'x.png', contentType: 'image/png' })
      .expect(400);
    const file = await http().get(`${P}/documents/${doc.body.id}/file`).set(bearer(t)).expect(200);
    expect(Buffer.compare(file.body as Buffer, PNG)).toBe(0);

    // Admin
    const admin = await http()
      .post(`${P}/auth/admin/login`)
      .send({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD })
      .expect(200);
    const at = admin.body.accessToken as string;
    await http().post(`${P}/auth/admin/login`).send({ email: process.env.ADMIN_EMAIL, password: 'wrong-password-1' }).expect(401);
    const userId = s.user.id as string;
    const detail = await http().get(`${P}/admin/users/${userId}`).set(bearer(at)).expect(200);
    expect(detail.body.documents).toHaveLength(1);
    expect(detail.body.verificationHistory.length).toBeGreaterThan(0);
    expect(detail.body.vehicles).toHaveLength(1);
    await http().get(`${P}/documents/${doc.body.id}/file`).set(bearer(at)).expect(200);
    await http().patch(`${P}/admin/documents/${doc.body.id}`).set(bearer(at)).send({ status: 'APPROVED' }).expect(200);
    await http().delete(`${P}/me/documents/${doc.body.id}`).set(bearer(t)).expect(409);
    await http().patch(`${P}/admin/users/${userId}/kyc`).set(bearer(at)).send({ status: 'VERIFIED' }).expect(200);

    const me = await http().get(`${P}/me`).set(bearer(t)).expect(200);
    expect(me.body.kycStatus).toBe('VERIFIED');
    // No RC uploaded yet, so verifying the driver leaves the truck pending (it needs its own evidence).
    expect(me.body.driverProfile.primaryVehicle.status).toBe('PENDING');
    await http().post(`${P}/me/documents`).set(bearer(t)).field('type', 'VEHICLE_RC').field('vehicleId', v.body.id).attach('file', PNG, { filename: 'rc.png', contentType: 'image/png' }).expect(201);
    await http().patch(`${P}/admin/vehicles/${v.body.id}`).set(bearer(at)).send({ status: 'APPROVED' }).expect(200);
    expect((await http().get(`${P}/me`).set(bearer(t)).expect(200)).body.driverProfile.primaryVehicle.status).toBe('APPROVED');
    await http().patch(`${P}/me/driver/status`).set(bearer(t)).send({ isOnline: true }).expect(200);
    const notes = await http().get(`${P}/notifications`).set(bearer(t)).expect(200);
    expect(JSON.stringify(notes.body)).toMatch(/verified/i);

    // Another driver cannot read this driver's document
    const other = await otpLogin(fresh.phone());
    await http().get(`${P}/documents/${doc.body.id}/file`).set(bearer(other.accessToken)).expect(404);
  });
});

describe('persistence across an API restart', () => {
  it('keeps the user, profile and refresh session after the app is rebooted', async () => {
    const s = await otpLogin(fresh.phone());
    const t = (await http().post(`${P}/me/role`).set(bearer(s.accessToken)).send({ role: 'SUPPLIER' }).expect(201)).body;
    await http().put(`${P}/me/supplier-profile`).set(bearer(t.accessToken)).send({ businessName: 'Restart Traders (e2e)', goodsCategory: 'FMCG' }).expect(200);

    await app.close();
    ({ app, sms, http } = await bootApp()); // brand-new Nest app, nothing kept in memory

    const r = await http().post(`${P}/auth/refresh`).send({ refreshToken: t.refreshToken }).expect(200);
    const me = await http().get(`${P}/me`).set(bearer(r.body.accessToken)).expect(200);
    expect(me.body).toMatchObject({ id: s.user.id, roles: ['SUPPLIER'], supplierProfile: { businessName: 'Restart Traders (e2e)' } });
  });
});
