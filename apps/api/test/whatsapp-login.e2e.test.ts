/** Sign in with WhatsApp: signed webhook calls like Meta's, no real WhatsApp involved. */
process.env.WHATSAPP_NUMBER = '+91 90000 00001';
process.env.WHATSAPP_APP_SECRET = 'e2e-meta-app-secret';
process.env.WHATSAPP_VERIFY_TOKEN = 'e2e-verify-words';

import { after, before, beforeEach, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import { bootApp, expect, fresh } from './helpers';
import { hmac } from '../src/common/crypto';
import { config } from '../src/config/config';
import { PrismaService } from '../src/prisma/prisma.service';

const P = '/api/v1/auth';
let app: INestApplication;
let http: Awaited<ReturnType<typeof bootApp>>['http'];
let prisma: PrismaService;

before(async () => {
  ({ app, http } = await bootApp());
  prisma = app.get(PrismaService);
});
after(async () => {
  await app?.close();
});
beforeEach(() => {
  config.phoneLogin = 'whatsapp';
});

const start = async (phone: string) => (await http().post(`${P}/whatsapp/start`).send({ phone }).expect(200)).body;
const finish = (secret: string, status = 200, newPassword?: string) => http().post(`${P}/whatsapp/finish`).send({ secret, newPassword }).expect(status);

function message(text: string, from?: string, opts: { secret?: string; field?: string } = {}) {
  const raw = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ id: '1', changes: [{ field: opts.field ?? 'messages', value: {
      messaging_product: 'whatsapp',
      metadata: { display_phone_number: '919000000001', phone_number_id: '2' },
      messages: [{ ...(from ? { from } : {}), from_user_id: 'IN.1', id: 'wamid.1', timestamp: '1', type: 'text', text: { body: text } }],
    } }] }],
  });
  return http().post(`${P}/whatsapp/webhook`)
    .set('Content-Type', 'application/json')
    .set('X-Hub-Signature-256', `sha256=${hmac(opts.secret ?? 'e2e-meta-app-secret', raw)}`)
    .send(raw);
}

describe('sign in with WhatsApp', () => {
  it('switches between WhatsApp and SMS with one setting', async () => {
    const method = async () => (await http().get(`${P}/phone-login`).expect(200)).body.method;
    expect(await method()).toBe('whatsapp');
    config.phoneLogin = 'sms';
    expect(await method()).toBe('sms');
    expect((await http().post(`${P}/whatsapp/start`).send({ phone: fresh.phone() }).expect(503)).body.code).toBe('WHATSAPP_OFF');
    config.phoneLogin = 'whatsapp';
    const { appSecret } = config.whatsapp;
    config.whatsapp.appSecret = '';
    try {
      expect(await method()).toBe('sms');
      await message('GK-ABCDEFGH', '919876543210', { secret: '' }).expect(403);
    } finally {
      config.whatsapp.appSecret = appSecret;
    }
  });

  it('answers the check Meta makes when the webhook address is saved', async () => {
    const check = (token: string, status: number) => http().get(`${P}/whatsapp/webhook`).query({ 'hub.mode': 'subscribe', 'hub.verify_token': token, 'hub.challenge': '11587' }).expect(status);
    expect((await check('e2e-verify-words', 200)).text).toBe('11587');
    await check('something else', 403);
  });

  it('signs in once the message arrives from the same number', async () => {
    const phone = fresh.phone();
    const s = await start(phone);
    expect(s.number).toBe('919000000001');
    expect(s.code).toMatch(/^GK-[A-HJ-NP-Z2-9]{8}$/);
    expect((await finish(s.secret)).body).toEqual({ status: 'waiting' });
    await message(`Apna Vahaan sign-in code: ${s.code}\nSend this only if…`, `91${phone}`).expect(200);
    const done = (await finish(s.secret)).body;
    expect(done.status).toBe('done');
    expect(done.session.user).toMatchObject({ phone, roles: [] });
    expect((await prisma.user.findUnique({ where: { phone } }))?.phoneVerified).toBe(true);
    // Once only, and the code itself is no secret: it never signs anyone in.
    expect((await finish(s.secret, 400)).body.code).toBe('WHATSAPP_EXPIRED');
    await finish(`${s.code}-padded-to-be-long`, 400);
  });

  it('accepts a code typed by hand', async () => {
    const phone = fresh.phone();
    const s = await start(phone);
    await message(s.code.toLowerCase(), `91${phone}`).expect(200);
    expect((await finish(s.secret)).body.status).toBe('done');
  });

  it('refuses another number and a hidden number, then still accepts the right one', async () => {
    const phone = fresh.phone();
    const s = await start(phone);
    await message(s.code, `91${fresh.phone()}`).expect(200);
    expect((await finish(s.secret)).body).toEqual({ status: 'wrong_number' });
    await message(s.code).expect(200);
    expect((await finish(s.secret)).body).toEqual({ status: 'hidden_number' });
    expect(await prisma.user.findUnique({ where: { phone } })).toBeNull();
    await message(s.code, `91${phone}`).expect(200);
    await message(s.code, `91${fresh.phone()}`).expect(200);
    expect((await finish(s.secret)).body.status).toBe('done');
  });

  it('ignores forged calls, other events and expired codes', async () => {
    const phone = fresh.phone();
    const s = await start(phone);
    await message(s.code, `91${phone}`, { secret: 'not-the-secret' }).expect(403);
    await http().post(`${P}/whatsapp/webhook`).send({ entry: [] }).expect(403);
    await message(s.code, `91${phone}`, { field: 'message_echoes' }).expect(200);
    await message('hello', `91${phone}`).expect(200);
    expect((await finish(s.secret)).body.status).toBe('waiting');
    await prisma.whatsappLogin.updateMany({ where: { phone }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await message(s.code, `91${phone}`).expect(200);
    await finish(s.secret, 400);
    expect(await prisma.user.findUnique({ where: { phone } })).toBeNull();
  });

  it('resets a forgotten password and ends the sign-ins of someone who never proved the number', async () => {
    const phone = fresh.phone();
    const old = (await http().post(`${P}/password/sign-up`).send({ name: 'Ravi Kumar', phone, password: 'truck-wala-77' }).expect(200)).body;
    const s = await start(phone);
    await message(s.code, `91${phone}`).expect(200);
    expect((await finish(s.secret, 200, 'naya-password-9')).body.status).toBe('done');
    await http().post(`${P}/refresh`).send({ refreshToken: old.refreshToken }).expect(401);
    await http().post(`${P}/password/sign-in`).send({ phone, password: 'truck-wala-77' }).expect(401);
    await http().post(`${P}/password/sign-in`).send({ phone, password: 'naya-password-9' }).expect(200);
  });

  it('limits how often one number can start', async () => {
    const phone = fresh.phone();
    for (let i = 0; i < 10; i++) await start(phone);
    await http().post(`${P}/whatsapp/start`).send({ phone }).expect(429);
  });
});
