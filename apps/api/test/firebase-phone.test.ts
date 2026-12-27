import assert from 'node:assert/strict';
import { after, it } from 'node:test';
import { UnauthorizedException } from '@nestjs/common';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FirebaseGoogleService } from '../src/modules/auth/firebase-google.service';
import { FirebasePhoneService } from '../src/modules/auth/firebase-phone.service';

const app = initializeApp({ projectId: 'demo-goodskart-test' }, 'goodskart-phone');
const service = new FirebasePhoneService();
const googleApp = initializeApp({ projectId: 'demo-goodskart-test' }, 'goodskart-google');
const googleService = new FirebaseGoogleService();
after(async () => {
  await deleteApp(app);
  await deleteApp(googleApp);
});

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

it('accepts only a verified address from the Google provider for admin sign-in', async (t) => {
  await assert.rejects(googleService.verify('invalid-token'), UnauthorizedException);
  const claims = (provider: string, email?: string, verified?: boolean) =>
    t.mock.method(getAuth(googleApp), 'verifyIdToken', async () => ({ firebase: { sign_in_provider: provider }, email, email_verified: verified }));
  const good = claims('google.com', 'Owner@Example.com', true);
  assert.equal(await googleService.verify('test-token'), 'owner@example.com');
  good.mock.restore();
  for (const [provider, email, verified] of [['password', 'owner@example.com', true], ['google.com', 'owner@example.com', false], ['google.com', undefined, true]] as const) {
    const bad = claims(provider, email, verified);
    await assert.rejects(googleService.verify('test-token'), UnauthorizedException);
    bad.mock.restore();
  }
});

it("knows a driver or supplier by Google's own account id", async (t) => {
  const claims = (identities?: object) =>
    t.mock.method(getAuth(googleApp), 'verifyIdToken', async () => ({
      firebase: { sign_in_provider: 'google.com', identities }, email: 'Meena@Example.com', email_verified: true, name: ' Meena Devi ',
    }));
  const good = claims({ 'google.com': ['1234567890'] });
  assert.deepEqual(await googleService.identify('test-token'), { id: '1234567890', email: 'meena@example.com', name: 'Meena Devi' });
  good.mock.restore();
  claims({});
  await assert.rejects(googleService.identify('test-token'), UnauthorizedException);
});
