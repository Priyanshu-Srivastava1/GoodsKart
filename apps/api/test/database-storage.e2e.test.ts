/** Uploads kept in the database (UPLOAD_STORE=database), as on hosts whose disk is wiped on restart. */
process.env.UPLOAD_STORE = 'database';

import { after, before, it } from 'node:test';
import assert from 'node:assert/strict';
import type { INestApplication } from '@nestjs/common';
import { bootApp, fresh, PNG, type CapturingSms } from './helpers';
import { config } from '../src/config/config';
import { PrismaService } from '../src/prisma/prisma.service';

const P = '/api/v1';
let app: INestApplication;
let sms: CapturingSms;
let http: Awaited<ReturnType<typeof bootApp>>['http'];
let token = '';
const auth = () => ({ Authorization: `Bearer ${token}` });
const upload = () => http().post(`${P}/me/documents`).set(auth()).field('type', 'PAN_CARD').attach('file', PNG, { filename: 'pan.png', contentType: 'image/png' });

before(async () => {
  ({ app, sms, http } = await bootApp());
  const phone = fresh.phone();
  await http().post(`${P}/auth/otp/request`).send({ phone }).expect(200);
  token = (await http().post(`${P}/auth/otp/verify`).send({ phone, code: sms.codes.get(phone) }).expect(200)).body.accessToken;
});
after(async () => {
  await app?.close();
});

it('keeps an uploaded document across a restart and deletes it with the record', async () => {
  const doc = (await upload().expect(201)).body;
  await app.close();
  ({ app, sms, http } = await bootApp());
  const file = await http().get(`${P}/documents/${doc.id}/file`).set(auth()).expect(200);
  assert.equal(Buffer.compare(file.body as Buffer, PNG), 0);

  const prisma = app.get(PrismaService);
  const { storageKey } = await prisma.document.findUniqueOrThrow({ where: { id: doc.id } });
  await http().delete(`${P}/me/documents/${doc.id}`).set(auth()).expect(204);
  assert.equal(await prisma.storedFile.findUnique({ where: { key: storageKey } }), null);
});

it('refuses uploads before the database fills up', async () => {
  const max = config.uploads.dbMaxBytes;
  config.uploads.dbMaxBytes = 1;
  try {
    const r = await upload().expect(503);
    assert.equal(r.body.code, 'STORAGE_FULL');
  } finally {
    config.uploads.dbMaxBytes = max;
  }
});

it('answers the liveness check', async () => {
  await http().get(`${P}/health/live`).expect(200, { status: 'ok' });
});

it('stops password guessing on the admin login', async () => {
  const email = `nobody-${fresh.phone()}@example.com`;
  const guess = () => http().post(`${P}/auth/admin/login`).send({ email, password: 'wrong-password-1' });
  for (let i = 0; i < 5; i++) await guess().expect(401);
  const r = await guess().expect(429);
  assert.equal(r.body.code, 'TOO_MANY_ATTEMPTS');
});
