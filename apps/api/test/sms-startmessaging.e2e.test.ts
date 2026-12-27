/**
 * SMS codes through StartMessaging, against a local stub that answers like api.startmessaging.com (no real key, no SMS sent):
 * the request we send, their refusals, sign-in on a deployed API, and the limits that keep the bill small.
 */
const STUB_PORT = 4794;
process.env.STARTMESSAGING_API_KEY = 'e2e-startmessaging-key';
process.env.STARTMESSAGING_URL = `http://127.0.0.1:${STUB_PORT}`;

import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import { createServer, type Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { bootApp, expect, fresh } from './helpers';
import { config } from '../src/config/config';
import { SmsSender, StartMessagingSender, smsSenderProvider } from '../src/modules/auth/sms/sms.sender';
import { PrismaService } from '../src/prisma/prisma.service';

const P = '/api/v1/auth';
const sent = { status: 201, body: { success: true, statusCode: 201, data: { requestId: 'r', messageId: 'm', status: 'sent' } } };
const refused = (status: number, code: string) => ({ status, body: { success: false, statusCode: status, requestId: 'q', error: { code, message: 'no' } } });

let stub: Server;
let app: INestApplication;
let http: Awaited<ReturnType<typeof bootApp>>['http'];
let prisma: PrismaService;
let answer: { status: number; body: unknown } = sent;
const calls: { url?: string; key?: unknown; body: any }[] = [];
const limits = { ...config.otp };
const { phoneLogin } = config;

before(async () => {
  stub = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      calls.push({ url: `${req.method} ${req.url}`, key: req.headers['x-api-key'], body: JSON.parse(raw || '{}') });
      res.writeHead(answer.status, { 'Content-Type': 'application/json' }).end(JSON.stringify(answer.body));
    });
  });
  await new Promise<void>((resolve) => stub.listen(STUB_PORT, '127.0.0.1', resolve));
  ({ app, http } = await bootApp());
  prisma = app.get(PrismaService);
  // The test app swaps in a fake sender; use the real one here.
  const real = new StartMessagingSender();
  app.get(SmsSender).sendOtp = (phone, code) => real.sendOtp(phone, code);
});
after(async () => {
  await app?.close();
  stub.close();
});
beforeEach(async () => {
  await prisma.otpChallenge.deleteMany();
  calls.length = 0;
  answer = sent;
  // As on Render: the local OTP tools are off there.
  process.env.NODE_ENV = 'production';
  process.env.RENDER = 'true';
});
afterEach(() => {
  process.env.NODE_ENV = 'test';
  delete process.env.RENDER;
  Object.assign(config.otp, limits);
  config.phoneLogin = phoneLogin;
  config.sms.startMessagingKey = 'e2e-startmessaging-key';
});

const ask = (phone: string, ip = '203.0.113.5') => http().post(`${P}/otp/request`).set('CF-Connecting-IP', ip).send({ phone });
const verify = (phone: string, code: string, newPassword?: string) => http().post(`${P}/otp/verify`).send({ phone, code, newPassword });
const method = async () => (await http().get(`${P}/phone-login`).expect(200)).body.method;

describe('SMS codes through StartMessaging', () => {
  it('is on only while its key is set and Firebase or WhatsApp is not chosen', async () => {
    expect(smsSenderProvider.useClass).toBe(StartMessagingSender);
    expect(await method()).toBe('otp');
    config.phoneLogin = 'sms';
    expect(await method()).toBe('otp');
    config.phoneLogin = 'firebase';
    expect(await method()).toBe('sms');
    await ask(fresh.phone()).expect(404);
    config.phoneLogin = phoneLogin;
    config.sms.startMessagingKey = '';
    expect(await method()).toBe('sms');
    await ask(fresh.phone()).expect(404);
    await verify(fresh.phone(), '123456').expect(404);
    expect(calls).toHaveLength(0);
  });

  it('sends our code and signs in with it, without ever returning the code', async () => {
    const phone = fresh.phone();
    const res = await ask(phone).expect(200);
    expect(res.body).toEqual({ retryAfterSeconds: 30, expiresInSeconds: 300 });
    expect(calls).toHaveLength(1);
    const { otp } = calls[0].body.variables;
    expect(otp).toMatch(/^\d{6}$/);
    expect(calls[0]).toEqual({ url: 'POST /otp/send', key: 'e2e-startmessaging-key', body: { phoneNumber: `+91${phone}`, variables: { otp } } });
    const session = (await verify(phone, otp, 'fresh-start-55').expect(200)).body;
    expect(session.user).toMatchObject({ phone, hasPassword: true });
    await verify(phone, otp).expect(400);
    // The registration helper stays a local tool.
    await http().post(`${P}/register`).send({}).expect(404);
  });

  it('says so when the SMS could not be sent', async () => {
    for (const [status, code] of [[400, 'INSUFFICIENT_BALANCE'], [401, 'UNAUTHORIZED'], [403, 'FORBIDDEN'], [500, 'X']] as const) {
      answer = refused(status, code);
      expect((await ask(fresh.phone()).expect(503)).body.code).toBe('OTP_SEND_FAILED');
    }
    answer = refused(400, 'RATE_LIMIT_EXCEEDED');
    expect((await ask(fresh.phone()).expect(429)).body.code).toBe('OTP_RATE_LIMIT');
  });

  it('sends one SMS when the same number asks many times at once', async () => {
    const phone = fresh.phone();
    const statuses = (await Promise.all(Array.from({ length: 8 }, () => ask(phone)))).map((r) => r.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(1);
    expect(statuses.filter((s) => s === 429)).toHaveLength(7);
    expect(calls).toHaveLength(1);
  });

  it('limits one number per hour', async () => {
    Object.assign(config.otp, { resendAfterSeconds: 0, maxPerHour: 2 });
    const phone = fresh.phone();
    await ask(phone).expect(200);
    await ask(phone).expect(200);
    expect((await ask(phone).expect(429)).body.code).toBe('OTP_RATE_LIMIT');
    await ask(fresh.phone()).expect(200);
  });

  it('limits one visitor across different numbers, even all at once', async () => {
    config.otp.maxPerAddressPerHour = 3;
    const statuses = (await Promise.all(Array.from({ length: 8 }, () => ask(fresh.phone())))).map((r) => r.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(3);
    expect(calls).toHaveLength(3);
    await ask(fresh.phone(), '203.0.113.6').expect(200);
  });

  it('counts one IPv6 network as one visitor', async () => {
    config.otp.maxPerAddressPerHour = 1;
    await ask(fresh.phone(), '2409:4060:2e8a:1::5').expect(200);
    await ask(fresh.phone(), '2409:4060:2e8a:1:aa:bb:cc:dd').expect(429);
    await ask(fresh.phone(), '2409:4060:2e8a:2::5').expect(200);
  });

  it('limits the whole site per day', async () => {
    config.otp.maxPerDay = 2;
    await ask(fresh.phone(), '203.0.113.1').expect(200);
    await ask(fresh.phone(), '203.0.113.2').expect(200);
    expect((await ask(fresh.phone(), '203.0.113.3').expect(429)).body.code).toBe('OTP_DAILY_LIMIT');
    expect(calls).toHaveLength(2);
    await prisma.otpChallenge.updateMany({ data: { createdAt: new Date(Date.now() - 25 * 3_600_000) } });
    await ask(fresh.phone(), '203.0.113.3').expect(200);
  });

  it('allows five guesses for a code, even all at once', async () => {
    const phone = fresh.phone();
    await ask(phone).expect(200);
    const { otp } = calls[0].body.variables;
    const wrong = otp === '000000' ? '111111' : '000000';
    const codes = (await Promise.all(Array.from({ length: 12 }, () => verify(phone, wrong)))).map((r) => r.body.code);
    expect(codes.filter((c) => c === 'OTP_INVALID')).toHaveLength(5);
    expect((await verify(phone, otp).expect(400)).body.code).toBe('OTP_LOCKED');
  });
});
