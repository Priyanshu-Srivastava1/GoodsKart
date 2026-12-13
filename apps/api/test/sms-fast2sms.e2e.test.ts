/**
 * Fast2SMS sender against a local stub that answers like fast2sms.com/dev/bulkV2 (no real key, no SMS sent).
 * Checks the DLT request (key header, sender, message ID, code, number) and that a "return: false" answer fails.
 */
const STUB_PORT = 4793;
process.env.FAST2SMS_API_KEY = 'e2e-fast2sms-key';
process.env.FAST2SMS_SENDER_ID = 'GDSKRT';
process.env.FAST2SMS_OTP_MESSAGE_ID = '123456';
process.env.FAST2SMS_URL = `http://127.0.0.1:${STUB_PORT}/dev/bulkV2`;

import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { Fast2SmsSender } from '../src/modules/auth/sms/sms.sender';

let stub: Server;
const calls: { key: string; body: any }[] = [];
let answer: { status: number; body: unknown } = { status: 200, body: { return: true, request_id: 'r1', message: ['SMS sent successfully.'] } };

before(async () => {
  stub = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      calls.push({ key: String(req.headers.authorization), body: JSON.parse(raw || '{}') });
      res.writeHead(answer.status, { 'Content-Type': 'application/json' }).end(JSON.stringify(answer.body));
    });
  });
  await new Promise<void>((resolve) => stub.listen(STUB_PORT, '127.0.0.1', resolve));
});

after(() => stub.close());

describe('Fast2SMS OTP sender', () => {
  it('sends the code on the DLT route', async () => {
    await new Fast2SmsSender().sendOtp('9876543210', '482913');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].key, 'e2e-fast2sms-key');
    assert.deepEqual(calls[0].body, { route: 'dlt', sender_id: 'GDSKRT', message: '123456', variables_values: '482913', numbers: '9876543210' });
  });

  it('fails when Fast2SMS answers 200 with return: false', async () => {
    answer = { status: 200, body: { return: false, status_code: 412, message: 'Invalid Message ID' } };
    await assert.rejects(new Fast2SmsSender().sendOtp('9876543210', '111111'), /SMS delivery failed/);
  });

  it('fails on an HTTP error', async () => {
    answer = { status: 401, body: { return: false, message: 'Invalid Authentication' } };
    await assert.rejects(new Fast2SmsSender().sendOtp('9876543210', '111111'), /SMS delivery failed/);
  });
});
