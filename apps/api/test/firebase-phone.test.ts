import assert from 'node:assert/strict';
import { after, it } from 'node:test';
import { UnauthorizedException } from '@nestjs/common';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FirebasePhoneService } from '../src/modules/auth/firebase-phone.service';

const app = initializeApp({ projectId: 'demo-goodskart-test' }, 'goodskart-phone');
const service = new FirebasePhoneService();
after(() => deleteApp(app));

it('requires an ID token accepted by Firebase Admin', async () => {
  await assert.rejects(service.verify('invalid-token'), UnauthorizedException);
});

it('uses the verified Indian mobile number as the GoodsKart identity', async (t) => {
  t.mock.method(getAuth(app), 'verifyIdToken', async () => ({
    firebase: { sign_in_provider: 'phone' }, phone_number: '+919876543210',
  }));
  assert.equal(await service.verify('test-token'), '9876543210');
});

it('rejects other sign-in providers and unsupported or missing numbers', async (t) => {
  for (const [provider, phone] of [['password', '+919876543210'], ['phone', '+16505550123'], ['phone', undefined]]) {
    const verify = t.mock.method(getAuth(app), 'verifyIdToken', async () => ({
      firebase: { sign_in_provider: provider }, phone_number: phone,
    }));
    await assert.rejects(service.verify('test-token'), UnauthorizedException);
    verify.mock.restore();
  }
});
