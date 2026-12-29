/**
 * Razorpay test mode against a local stub of api.razorpay.com: server-created order, hosted checkout page,
 * checkout signature verification, webhook signature + de-duplication, refunds and history.
 * The stub only plays Razorpay's REST API; signatures are computed exactly as Razorpay documents them.
 */
import { KEY_SECRET, RZP_STUB_PORT, WEBHOOK_SECRET } from './payments-env';
import { after, before, describe, it } from 'node:test';
import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { bootApp, expect, type CapturingSms } from './helpers';
import { bearer, flow, P } from './flow';

let app: INestApplication;
let sms: CapturingSms;
let http: Awaited<ReturnType<typeof bootApp>>['http'];
let stub: Server;
const orders = new Map<string, { id: string; amount: number; currency: string; receipt: string; status: string }>();
const payments = new Map<string, any>();
const refunds: any[] = [];
let seq = 0;
const RUN = Date.now().toString(36);

const sign = (s: string, secret: string) => createHmac('sha256', secret).update(s).digest('hex');
function pay(orderId: string, status: 'captured' | 'failed' | 'authorized', over: Record<string, unknown> = {}) {
  const o = orders.get(orderId)!;
  const p = { id: `pay_${RUN}${++seq}`, entity: 'payment', amount: o.amount, currency: 'INR', status, order_id: orderId, method: 'card', amount_refunded: 0, refund_status: null, captured: status === 'captured', error_code: status === 'failed' ? 'BAD_REQUEST_ERROR' : null, error_description: status === 'failed' ? 'Card declined by test bank' : null, ...over };
  payments.set(p.id, p);
  return p;
}
const webhookBody = (event: string, payload: Record<string, unknown>) => JSON.stringify({ entity: 'event', account_id: 'acc_E2E', event, contains: Object.keys(payload), payload, created_at: Math.floor(Date.now() / 1000) });

before(async () => {
  await new Promise<void>((resolve) => {
    stub = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        const send = (code: number, d: unknown) => res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(d));
        const auth = Buffer.from(String(req.headers.authorization ?? '').replace('Basic ', ''), 'base64').toString();
        if (auth !== `rzp_test_E2Estub000001:${KEY_SECRET}`) return send(401, { error: { code: 'BAD_REQUEST_ERROR', description: 'The api key provided is invalid' } });
        const url = req.url ?? '';
        const body = raw ? JSON.parse(raw) : {};
        let m: RegExpMatchArray | null;
        if (req.method === 'POST' && url === '/v1/orders') {
          const o = { id: `order_${RUN}${++seq}`, entity: 'order', amount: body.amount, currency: body.currency, receipt: body.receipt, status: 'created', notes: body.notes };
          orders.set(o.id, o);
          return send(200, o);
        }
        if (req.method === 'GET' && (m = url.match(/^\/v1\/payments\/([^/]+)$/))) return payments.has(m[1]!) ? send(200, payments.get(m[1]!)) : send(400, { error: { description: 'The id provided does not exist' } });
        if (req.method === 'GET' && (m = url.match(/^\/v1\/orders\/([^/]+)\/payments$/))) return send(200, { entity: 'collection', items: [...payments.values()].filter((p) => p.order_id === m![1]) });
        if (req.method === 'POST' && (m = url.match(/^\/v1\/payments\/([^/]+)\/refund$/))) {
          const p = payments.get(m[1]!);
          const r = { id: `rfnd_${RUN}${++seq}`, entity: 'refund', payment_id: p.id, amount: body.amount, status: 'pending' };
          refunds.push(r);
          return send(200, r);
        }
        send(404, { error: { description: 'not found' } });
      });
    }).listen(RZP_STUB_PORT, '127.0.0.1', () => resolve());
  });
  ({ app, sms, http } = await bootApp());
});
after(async () => {
  await app?.close();
  stub?.close();
});

const hook = (event: string, payload: Record<string, unknown>, id: string, secret = WEBHOOK_SECRET) => {
  const raw = webhookBody(event, payload);
  return http().post(`${P}/payments/webhook`).set('Content-Type', 'application/json').set('X-Razorpay-Signature', sign(raw, secret)).set('X-Razorpay-Event-Id', id).send(raw);
};

describe('Razorpay payments (test mode, stubbed API)', () => {
  it('order → checkout → signature → webhook → refund → history', async () => {
    const f = flow(http, sms);
    const sup = await f.supplier('Payments Test');
    const drv = await f.driver('Mahesh Pawar');
    const other = await f.supplier('Not Mine');
    const { bookingId } = await f.booking(sup, drv, 21000);

    expect((await http().get(`${P}/payments/config`).set(bearer(sup.token)).expect(200)).body).toEqual({ enabled: true, mode: 'test', webhook: true });
    expect((await http().get(`${P}/bookings/${bookingId}/payment`).set(bearer(sup.token)).expect(200)).body).toMatchObject({ amount: 2100000, state: 'UNPAID', canPay: true });
    await http().get(`${P}/bookings/${bookingId}/payment`).set(bearer(other.token)).expect(404);
    await http().get(`${P}/bookings/${bookingId}/payment`).set(bearer(drv.token)).expect(403);

    // Server creates the order; a second tap reuses it.
    const c1 = (await http().post(`${P}/bookings/${bookingId}/payment/checkout`).set(bearer(sup.token)).send({ returnUrl: 'exp://192.168.1.58:8081/--/payment-done' }).expect(201)).body;
    const c2 = (await http().post(`${P}/bookings/${bookingId}/payment/checkout`).set(bearer(sup.token)).send({}).expect(201)).body;
    expect(c1.amount).toBe(2100000);
    expect(c2.orderId).toBe(c1.orderId);
    // Website: the checkout page may send the browser back to our own site (LAN address in development).
    const cw = (await http().post(`${P}/bookings/${bookingId}/payment/checkout`).set(bearer(sup.token)).send({ returnUrl: 'http://192.168.1.58:3000/payment-done' }).expect(201)).body;
    const webPage = await http().get(`${P}/payments/checkout`).query({ t: new URL(cw.checkoutUrl).searchParams.get('t') }).expect(200);
    expect(webPage.text).toMatch(/http:\/\/192\.168\.1\.58:3000\/payment-done\?bookingId=/);
    expect(orders.get(c1.orderId)!.amount).toBe(2100000);
    const t = new URL(c1.checkoutUrl).searchParams.get('t')!;

    // Hosted checkout page (public, token-protected; the token is not a login).
    const page = await http().get(`${P}/payments/checkout`).query({ t }).expect(200);
    expect(page.text).toMatch(new RegExp(c1.orderId));
    expect(page.text).toMatch(/rzp_test_E2Estub000001/);
    expect(page.text).toMatch(/TEST MODE/);
    expect(page.text).toMatch(/exp:\/\/192\.168\.1\.58:8081\/--\/payment-done\?bookingId=/);
    expect(page.text).not.toMatch(new RegExp(KEY_SECRET));
    expect(page.headers['referrer-policy']).toBe('no-referrer');
    await http().get(`${P}/payments/checkout`).query({ t: 'nope' }).expect(403);
    await http().get(`${P}/me`).set(bearer(t)).expect(401);

    // Checkout success: wrong signature refused, right one verified and read back from Razorpay.
    const p1 = pay(c1.orderId, 'captured');
    const bad = await http().post(`${P}/payments/checkout/verify`).query({ t }).send({ razorpay_order_id: c1.orderId, razorpay_payment_id: p1.id, razorpay_signature: sign(`${c1.orderId}|${p1.id}`, 'wrong-secret') }).expect(400);
    expect(bad.body.code).toBe('BAD_SIGNATURE');
    const ok = (await http().post(`${P}/payments/checkout/verify`).query({ t }).send({ razorpay_order_id: c1.orderId, razorpay_payment_id: p1.id, razorpay_signature: sign(`${c1.orderId}|${p1.id}`, KEY_SECRET) }).expect(200)).body;
    expect(ok).toMatchObject({ status: 'CAPTURED', signatureVerified: true, razorpayPaymentId: p1.id, method: 'card', amount: 2100000, mode: 'test' });
    expect((await http().get(`${P}/bookings/${bookingId}/payment`).set(bearer(sup.token)).expect(200)).body).toMatchObject({ state: 'PAID', canPay: false });
    expect((await http().post(`${P}/bookings/${bookingId}/payment/checkout`).set(bearer(sup.token)).send({}).expect(409)).body.code).toBe('ALREADY_PAID');
    // Paid online: nothing left to give the driver directly.
    expect((await http().get(`${P}/bookings/${bookingId}/fare`).set(bearer(sup.token)).expect(200)).body.state).toBe('PAID_ONLINE');
    expect((await http().post(`${P}/bookings/${bookingId}/fare/method`).set(bearer(sup.token)).send({ method: 'CASH' }).expect(409)).body.code).toBe('ALREADY_PAID');
    const direct = await f.booking(sup, drv, 9000, 3);
    for (const action of ['START', 'LOADED', 'START_DELIVERY']) await http().post(`${P}/bookings/${direct.bookingId}/trip`).set(bearer(drv.token)).send({ action, confirmAway: true }).expect(201);
    await http().post(`${P}/bookings/${direct.bookingId}/fare/received`).set(bearer(drv.token)).send({ method: 'CASH' }).expect(200);
    expect((await http().post(`${P}/bookings/${direct.bookingId}/payment/checkout`).set(bearer(sup.token)).send({}).expect(409)).body.code).toBe('ALREADY_PAID');
    const list = (await http().get(`${P}/me/bookings`).set(bearer(sup.token)).expect(200)).body;
    expect(list.items.find((b: { id: string }) => b.id === bookingId).paymentStatus).toBe('CAPTURED');

    // Webhooks: bad signature refused; good one handled once; a late failed attempt can't undo the capture.
    await hook('payment.captured', { payment: { entity: p1 } }, `evt_bad_${RUN}`, 'wrong-secret').expect(400);
    expect((await hook('payment.captured', { payment: { entity: p1 } }, `evt_A1_${RUN}`).expect(200)).body.outcome).toMatch(/no change|CAPTURED/);
    expect((await hook('payment.captured', { payment: { entity: p1 } }, `evt_A1_${RUN}`).expect(200)).body.outcome).toBe('duplicate');
    const late = pay(c1.orderId, 'failed');
    expect((await hook('payment.failed', { payment: { entity: late } }, `evt_A2_${RUN}`).expect(200)).body.outcome).toMatch(/already paid/);
    expect((await hook('payment.captured', { payment: { entity: { ...p1, id: 'pay_someone_else', order_id: 'order_someone_else' } } }, `evt_A3_${RUN}`).expect(200)).body.outcome).toMatch(/not an Apna Vahaan order/);

    // Refunds (admin): partial, pending until Razorpay's webhook says processed.
    const admin = await f.adminToken();
    await http().post(`${P}/admin/payments/${ok.id}/refunds`).set(bearer(sup.token)).send({ amount: 5000, reason: 'Short delivery' }).expect(403);
    expect((await http().post(`${P}/admin/payments/${ok.id}/refunds`).set(bearer(admin)).send({ amount: 50000, reason: 'Too much' }).expect(400)).body.code).toBe('REFUND_TOO_LARGE');
    const r1 = (await http().post(`${P}/admin/payments/${ok.id}/refunds`).set(bearer(admin)).send({ amount: 5000, reason: 'Short delivery' }).expect(201)).body;
    expect(r1).toMatchObject({ status: 'CAPTURED', refunded: 0, refunds: [{ amount: 500000, status: 'PENDING', reason: 'Short delivery' }] });
    expect(refunds[0]).toMatchObject({ payment_id: p1.id, amount: 500000 });
    await hook('refund.processed', { refund: { entity: { ...refunds[0], status: 'processed' } }, payment: { entity: { ...p1, amount_refunded: 500000, refund_status: 'partial' } } }, `evt_R1_${RUN}`).expect(200);
    const mine = (await http().get(`${P}/me/payments`).set(bearer(sup.token)).expect(200)).body;
    expect(mine[0]).toMatchObject({ bookingId, status: 'PARTIALLY_REFUNDED', refunded: 500000, refunds: [{ status: 'PROCESSED', amount: 500000 }] });
    expect((await http().get(`${P}/me/payments`).set(bearer(other.token)).expect(200)).body).toHaveLength(0);

    // Admin views
    const adminList = (await http().get(`${P}/admin/payments`).set(bearer(admin)).query({ search: ok.bookingCode }).expect(200)).body;
    expect(adminList).toMatchObject({ total: 1, config: { enabled: true, mode: 'test' } });
    const events = (await http().get(`${P}/admin/payments/events`).set(bearer(admin)).expect(200)).body;
    expect(events.some((e: { event: string; bookingCode: string }) => e.event === 'refund.processed' && e.bookingCode === ok.bookingCode)).toBe(true);
  });

  it('records a failed attempt, then a later success found by admin sync', async () => {
    const f = flow(http, sms);
    const sup = await f.supplier('Retry Payer');
    const drv = await f.driver('Ganesh Shinde');
    const { bookingId } = await f.booking(sup, drv, 9000);
    const c = (await http().post(`${P}/bookings/${bookingId}/payment/checkout`).set(bearer(sup.token)).send({ returnUrl: 'https://evil.example/steal' }).expect(201)).body;
    const page = await http().get(`${P}/payments/checkout`).query({ t: new URL(c.checkoutUrl).searchParams.get('t') }).expect(200);
    expect(page.text).not.toMatch(/evil\.example/);
    const failed = pay(c.orderId, 'failed');
    await hook('payment.failed', { payment: { entity: failed } }, `evt_F1_${RUN}`).expect(200);
    const s1 = (await http().get(`${P}/bookings/${bookingId}/payment`).set(bearer(sup.token)).expect(200)).body;
    expect(s1).toMatchObject({ state: 'UNPAID', canPay: true, latest: { status: 'FAILED', errorDescription: 'Card declined by test bank' } });
    pay(c.orderId, 'captured');
    const admin = await f.adminToken();
    const synced = (await http().post(`${P}/admin/payments/${s1.latest.id}/sync`).set(bearer(admin)).expect(200)).body;
    expect(synced).toMatchObject({ status: 'CAPTURED', errorDescription: null });
  });
});
