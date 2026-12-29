/** Fare paid straight to the driver: their UPI QR or cash, with no payment gateway. */
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import { bootApp, expect, type CapturingSms } from './helpers';
import { bearer, flow, P } from './flow';

let app: INestApplication;
let sms: CapturingSms;
let http: Awaited<ReturnType<typeof bootApp>>['http'];

before(async () => {
  ({ app, sms, http } = await bootApp());
});
after(async () => {
  await app?.close();
});

const read = async (token: string, id: string) => (await http().get(`${P}/bookings/${id}/fare`).set(bearer(token)).expect(200)).body;
const post = (token: string, id: string, what: string, body: object = {}) => http().post(`${P}/bookings/${id}/fare/${what}`).set(bearer(token)).send(body);
const trip = (token: string, id: string, action: string) => http().post(`${P}/bookings/${id}/trip`).set(bearer(token)).send({ action, confirmAway: true }).expect(201);
const titles = async (token: string) => ((await http().get(`${P}/notifications`).set(bearer(token)).expect(200)).body as { title: string }[]).map((n) => n.title);

describe('Fare paid straight to the driver', () => {
  it('UPI: the QR opens when the goods are on the way, and only the driver can confirm', async () => {
    const f = flow(http, sms);
    const sup = await f.supplier('Upi Customer');
    const drv = await f.driver('Ramesh Kumar');
    const other = await f.supplier('Someone Else');
    const { bookingId: id } = await f.booking(sup, drv, 21000);

    // Before the driver adds a UPI ID only cash can be chosen.
    expect(await read(sup.token, id)).toMatchObject({ state: 'NOT_DUE', amount: 2100000, method: null, driverHasUpi: false, upi: null });
    expect((await post(sup.token, id, 'method', { method: 'UPI' }).expect(409)).body.code).toBe('NO_DRIVER_UPI');

    for (const bad of ['ramesh', 'ramesh@gmail.com', 'a b@ybl', '@ybl']) await http().put(`${P}/me/driver/upi`).set(bearer(drv.token)).send({ upiId: bad }).expect(400);
    expect((await http().put(`${P}/me/driver/upi`).set(bearer(drv.token)).send({ upiId: ' Ramesh.K@YBL ' }).expect(200)).body).toEqual({ upiId: 'ramesh.k@ybl' });
    await http().put(`${P}/me/driver/upi`).set(bearer(sup.token)).send({ upiId: 'x@ybl' }).expect(403);

    // Chosen early, but the customer is not shown where to pay until the goods move.
    expect((await post(sup.token, id, 'method', { method: 'UPI' }).expect(200)).body).toMatchObject({ state: 'NOT_DUE', method: 'UPI', driverHasUpi: true, upi: null });
    expect((await post(sup.token, id, 'paid').expect(409)).body.code).toBe('NOT_PAYABLE');
    expect((await post(drv.token, id, 'received', { method: 'UPI' }).expect(409)).body.code).toBe('NOT_PAYABLE');

    for (const a of ['START', 'LOADED', 'START_DELIVERY']) await trip(drv.token, id, a);
    const due = await read(sup.token, id);
    expect(due.state).toBe('DUE');
    expect(due.upi.id).toBe('ramesh.k@ybl');
    expect(due.upi.link).toBe(`upi://pay?pa=ramesh.k@ybl&pn=Ramesh%20Kumar&am=21000.00&cu=INR&tn=${encodeURIComponent(`Apna Vahaan ${(await http().get(`${P}/bookings/${id}/track`).set(bearer(sup.token)).expect(200)).body.code}`)}`);
    expect((await read(drv.token, id)).upi.link).toBe(due.upi.link);

    // Nobody else sees it, and the customer can't confirm for the driver.
    await http().get(`${P}/bookings/${id}/fare`).set(bearer(other.token)).expect(404);
    await post(other.token, id, 'paid').expect(404);
    await post(sup.token, id, 'received', { method: 'UPI' }).expect(403);

    // "I have paid" asks the driver once; it is not a payment.
    expect((await post(sup.token, id, 'paid').expect(200)).body.state).toBe('CUSTOMER_PAID');
    await post(sup.token, id, 'paid').expect(200);
    expect((await titles(drv.token)).filter((x) => x === 'Customer says they paid').length).toBe(1);

    await trip(drv.token, id, 'COMPLETE');
    expect((await read(sup.token, id)).state).toBe('CUSTOMER_PAID');
    expect((await post(drv.token, id, 'received', { method: 'UPI' }).expect(200)).body).toMatchObject({ state: 'RECEIVED', method: 'UPI' });
    // A second tap changes nothing.
    expect((await post(drv.token, id, 'received', { method: 'CASH' }).expect(200)).body).toMatchObject({ state: 'RECEIVED', method: 'UPI' });
    expect((await titles(sup.token)).filter((x) => x === 'Driver received your payment').length).toBe(1);
    expect(await read(sup.token, id)).toMatchObject({ state: 'RECEIVED', upi: null });
    expect((await post(sup.token, id, 'method', { method: 'CASH' }).expect(409)).body.code).toBe('ALREADY_PAID');
    const past = (await http().get(`${P}/me/bookings`).set(bearer(sup.token)).query({ scope: 'past' }).expect(200)).body;
    expect(past.items.find((b: { id: string }) => b.id === id).fareReceived).toBe('UPI');
  });

  it('cash: works with no UPI ID, and changing the choice clears "I have paid"', async () => {
    const f = flow(http, sms);
    const sup = await f.supplier('Cash Customer');
    const drv = await f.driver('Suresh Yadav');
    const { bookingId: id } = await f.booking(sup, drv, 9000);
    expect((await post(sup.token, id, 'method', { method: 'CASH' }).expect(200)).body.method).toBe('CASH');
    await post(sup.token, id, 'method', { method: 'CARD' }).expect(400);
    for (const a of ['START', 'LOADED', 'START_DELIVERY']) await trip(drv.token, id, a);
    expect((await post(sup.token, id, 'paid').expect(409)).body.code).toBe('NO_DRIVER_UPI');

    await http().put(`${P}/me/driver/upi`).set(bearer(drv.token)).send({ upiId: 'suresh@oksbi' }).expect(200);
    await post(sup.token, id, 'paid').expect(200);
    expect((await post(sup.token, id, 'method', { method: 'CASH' }).expect(200)).body).toMatchObject({ state: 'DUE', method: 'CASH' });
    expect((await post(drv.token, id, 'received', { method: 'CASH' }).expect(200)).body).toMatchObject({ state: 'RECEIVED', method: 'CASH' });
  });

  it('a cancelled booking has nothing to pay', async () => {
    const f = flow(http, sms);
    const sup = await f.supplier('Cancel Customer');
    const drv = await f.driver('Mohan Lal');
    const { bookingId: id } = await f.booking(sup, drv, 9000);
    await http().patch(`${P}/bookings/${id}/status`).set(bearer(sup.token)).send({ status: 'CANCELLED' }).expect(200);
    expect((await read(sup.token, id)).state).toBe('NOT_PAYABLE');
    await post(sup.token, id, 'method', { method: 'CASH' }).expect(409);
  });
});
