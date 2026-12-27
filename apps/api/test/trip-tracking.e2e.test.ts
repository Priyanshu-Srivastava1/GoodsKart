/**
 * Day 5B: driver trip steps, authorised live tracking over Socket.IO, stop on completion.
 * Maps and Razorpay are NOT configured in this suite, so it also checks the "not configured" states.
 */
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import { io, type Socket } from 'socket.io-client';
import { bootApp, expect, type CapturingSms } from './helpers';
import { bearer, flow, P } from './flow';

let app: INestApplication;
let sms: CapturingSms;
let http: Awaited<ReturnType<typeof bootApp>>['http'];
let url = '';
const sockets: Socket[] = [];

before(async () => {
  process.env.MAPS_PROVIDER = 'none';
  ({ app, sms, http } = await bootApp());
  await app.listen(0);
  const addr = app.getHttpServer().address();
  url = `http://127.0.0.1:${addr.port}/tracking`;
});
after(async () => {
  for (const s of sockets) s.close();
  await app?.close();
});

function connect(token: string | null): Promise<Socket> {
  const s = io(url, { transports: ['websocket'], auth: token ? { token } : {}, reconnection: false, forceNew: true });
  sockets.push(s);
  return new Promise((resolve, reject) => {
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}
const emit = <T = any>(s: Socket, ev: string, data: unknown) => s.timeout(5000).emitWithAck(ev, data) as Promise<T>;
const next = <T = any>(s: Socket, ev: string) => new Promise<T>((resolve, reject) => {
  const t = setTimeout(() => reject(new Error(`no ${ev}`)), 5000);
  s.once(ev, (d: T) => { clearTimeout(t); resolve(d); });
});

describe('driver trip + live tracking', () => {
  it('runs Start Trip → Goods Loaded → Start Delivery → Complete with live updates, then stops tracking', async () => {
    const f = flow(http, sms);
    const sup = await f.supplier('Tracking Test');
    const drv = await f.driver('Suresh Patil');
    const outsider = await f.supplier('Outsider');
    const { bookingId } = await f.booking(sup, drv);

    // Before the trip: route estimate (maps not configured), no truck position, tracking off.
    const t0 = (await http().get(`${P}/bookings/${bookingId}/track`).set(bearer(sup.token)).expect(200)).body;
    expect(t0).toMatchObject({ stage: 'NOT_STARTED', phase: 'TO_PICKUP', truck: null, tracking: { live: false }, route: { source: 'estimate', polyline: null } });
    expect(t0.route.distanceKm).toBeGreaterThan(100);
    expect((await http().get(`${P}/maps/config`).set(bearer(sup.token)).expect(200)).body).toEqual({ provider: 'none', routing: false, places: false });
    await http().get(`${P}/bookings/${bookingId}/track`).set(bearer(outsider.token)).expect(404);

    // Payments are not configured here: clear state, no fake success.
    expect((await http().get(`${P}/payments/config`).set(bearer(sup.token)).expect(200)).body).toEqual({ enabled: false, mode: null, webhook: false });
    const pay = (await http().get(`${P}/bookings/${bookingId}/payment`).set(bearer(sup.token)).expect(200)).body;
    expect(pay).toMatchObject({ state: 'NOT_CONFIGURED', canPay: false, latest: null });
    const no = await http().post(`${P}/bookings/${bookingId}/payment/checkout`).set(bearer(sup.token)).send({}).expect(503);
    expect(no.body.code).toBe('PAYMENTS_NOT_CONFIGURED');
    await http().post(`${P}/payments/webhook`).send({ event: 'payment.captured' }).expect(503);

    // Location before Start Trip is refused.
    expect((await http().post(`${P}/bookings/${bookingId}/location`).set(bearer(drv.token)).send({ lat: 18.6, lng: 73.8 }).expect(409)).body.code).toBe('TRACKING_OFF');
    // Steps can't be skipped, and only the driver can press them.
    await http().post(`${P}/bookings/${bookingId}/trip`).set(bearer(drv.token)).send({ action: 'LOADED' }).expect(409);
    await http().post(`${P}/bookings/${bookingId}/trip`).set(bearer(sup.token)).send({ action: 'START' }).expect(403);

    // Sockets: no token = disconnected; outsider can't join; supplier can.
    const anon = await connect(null).catch(() => null);
    if (anon) await new Promise((r) => setTimeout(r, 100));
    expect(anon === null || !anon.connected).toBe(true);
    const outsiderSock = await connect(outsider.token);
    expect((await emit(outsiderSock, 'track:join', { bookingId })).ok).toBe(false);
    const supSock = await connect(sup.token);
    const join0 = await emit(supSock, 'track:join', { bookingId });
    expect(join0).toMatchObject({ ok: true, track: { stage: 'NOT_STARTED' } });

    // Start Trip: tracking goes live. A supplier who opened the screen before the start gets it pushed.
    const startPush = next(supSock, 'track:update');
    const started = (await http().post(`${P}/bookings/${bookingId}/trip`).set(bearer(drv.token)).send({ action: 'START' }).expect(201)).body;
    expect(started).toMatchObject({ stage: 'TO_PICKUP', status: 'ACCEPTED', tracking: { live: true } });
    expect(await startPush).toMatchObject({ stage: 'TO_PICKUP', tracking: { live: true } });
    expect((await emit(supSock, 'track:join', { bookingId })).track.tracking.live).toBe(true);

    // Driver's phone sends a fix over the socket; supplier gets it with an ETA to pickup.
    const drvSock = await connect(drv.token);
    const upd = next(supSock, 'track:update');
    const ack = await emit(drvSock, 'driver:location', { bookingId, lat: 18.74, lng: 73.86, accuracyM: 12, speedKmph: 35, heading: 180, at: new Date(Date.now() - 2 * 3600_000).toISOString() });
    expect(ack.ok).toBe(true);
    const u1 = await upd;
    expect(u1).toMatchObject({ stage: 'TO_PICKUP', phase: 'TO_PICKUP', truck: { lat: 18.74, lng: 73.86, accuracyM: 12, speedKmph: 35, heading: 180 }, etaSource: 'estimate' });
    expect(u1.truck.updatedAt).toBeTruthy();
    expect(u1.etaMinutes).toBe(Math.round((u1.distanceLeftKm / 40) * 60));
    // Only the booking's driver can send its location.
    expect((await emit(outsiderSock, 'driver:location', { bookingId, lat: 18, lng: 73 })).ok).toBe(false);
    expect((await emit(supSock, 'driver:location', { bookingId, lat: 18, lng: 73 })).ok).toBe(false);
    expect((await emit(drvSock, 'driver:location', { bookingId, lat: 999, lng: 73 })).code).toBe('VALIDATION_ERROR');
    // An older queued fix never overwrites a newer one.
    await http().post(`${P}/bookings/${bookingId}/location`).set(bearer(drv.token)).send({ lat: 10, lng: 70, at: new Date(Date.now() - 3 * 3600_000).toISOString() }).expect(201);
    const t1 = (await http().get(`${P}/bookings/${bookingId}/track`).set(bearer(sup.token)).expect(200)).body;
    expect(t1.truck.lat).toBe(18.74);
    // Cancelling is still possible before loading.
    // Goods Loaded → Start Delivery: status IN_TRANSIT, ETA now to the drop. (In Pune: the load has only a city, so that counts as there.)
    await http().post(`${P}/bookings/${bookingId}/trip`).set(bearer(drv.token)).send({ action: 'LOADED' }).expect(201);
    expect((await http().patch(`${P}/bookings/${bookingId}/status`).set(bearer(sup.token)).send({ status: 'CANCELLED' }).expect(409)).body.code).toBe('BAD_TRANSITION');
    const deliv = (await http().post(`${P}/bookings/${bookingId}/trip`).set(bearer(drv.token)).send({ action: 'START_DELIVERY' }).expect(201)).body;
    expect(deliv).toMatchObject({ stage: 'TO_DROP', status: 'IN_TRANSIT', phase: 'TO_DROP' });
    await new Promise((r) => setTimeout(r, 50));
    // ~85 km two hours after the first fix: a plausible drive (impossible jumps are ignored, see maps-module tests).
    await http().post(`${P}/bookings/${bookingId}/location`).set(bearer(drv.token)).send({ lat: 19.0, lng: 73.1 }).expect(201);
    const t2 = (await http().get(`${P}/bookings/${bookingId}/track`).set(bearer(sup.token)).expect(200)).body;
    expect(t2).toMatchObject({ truck: { lat: 19, lng: 73.1 }, timeline: { startedAt: started.timeline.startedAt } });
    expect(t2.timeline.loadedAt).toBeTruthy();

    // Complete Trip: supplier gets track:ended; tracking stops and the position is no longer shown.
    const ended = next(supSock, 'track:ended');
    const done = (await http().post(`${P}/bookings/${bookingId}/trip`).set(bearer(drv.token)).send({ action: 'COMPLETE' }).expect(201)).body;
    expect(done).toMatchObject({ stage: 'COMPLETED', status: 'DELIVERED', phase: 'DONE', truck: null, tracking: { live: false } });
    expect((await ended).tracking.live).toBe(false);
    expect((await emit(drvSock, 'driver:location', { bookingId, lat: 19.05, lng: 72.9 })).code).toBe('TRACKING_OFF');
    expect((await http().post(`${P}/bookings/${bookingId}/location`).set(bearer(drv.token)).send({ lat: 19.05, lng: 72.9 }).expect(409)).body.code).toBe('TRACKING_OFF');
    await http().post(`${P}/bookings/${bookingId}/trip`).set(bearer(drv.token)).send({ action: 'COMPLETE' }).expect(409);
    const notes = (await http().get(`${P}/notifications`).set(bearer(sup.token)).expect(200)).body;
    expect(JSON.stringify(notes)).toMatch(/Goods loaded/);
    const hist = (await http().get(`${P}/me/bookings`).set(bearer(sup.token)).query({ scope: 'past' }).expect(200)).body;
    expect(hist.items[0]).toMatchObject({ status: 'DELIVERED', tripStage: 'COMPLETED', paymentStatus: null });
  });

  it('asks the driver to confirm Goods Loaded and Complete Trip away from the stop, and tells the supplier', async () => {
    const f = flow(http, sms);
    const sup = await f.supplier('Far Away');
    const drv = await f.driver('Mahesh Jadhav');
    // Exact points: Chakan MIDC, Pune → Andheri East, Mumbai.
    const pickup = { lat: 18.7606, lng: 73.8567 };
    const drop = { lat: 19.1136, lng: 72.8697 };
    const trip = async () => {
      const b = await f.booking(sup, drv, 18000, 1, { pickupLat: pickup.lat, pickupLng: pickup.lng, dropLat: drop.lat, dropLng: drop.lng });
      const act = (action: string, confirmAway?: boolean) => http().post(`${P}/bookings/${b.bookingId}/trip`).set(bearer(drv.token)).send({ action, confirmAway });
      const at = (p: { lat: number; lng: number }, minutesAgo: number, accuracyM = 10) =>
        http().post(`${P}/bookings/${b.bookingId}/location`).set(bearer(drv.token)).send({ ...p, accuracyM, at: new Date(Date.now() - minutesAgo * 60_000).toISOString() }).expect(201);
      const lastNote = async () => (await http().get(`${P}/notifications`).set(bearer(sup.token)).expect(200)).body[0].body as string;
      return { act, at, lastNote };
    };

    const a = await trip();
    await a.act('START').expect(201);
    // No position at all: ask, don't guess.
    expect((await a.act('LOADED').expect(409)).body.code).toBe('LOCATION_UNKNOWN');
    // About 14 km short of the pickup.
    await a.at({ lat: 18.634, lng: 73.8567 }, 14);
    const far = (await a.act('LOADED').expect(409)).body;
    expect(far).toMatchObject({ code: 'TRUCK_FAR', details: { km: 14 } });
    // A step that is not next stays refused, confirmed or not.
    expect((await a.act('COMPLETE', true).expect(409)).body.code).toBe('BAD_TRIP_STEP');
    expect((await a.act('LOADED', true).expect(201)).body.stage).toBe('LOADED');
    expect(await a.lastNote()).toMatch(/14 km from the pickup point/);
    await a.act('START_DELIVERY').expect(201);
    expect((await a.act('COMPLETE').expect(409)).body.code).toBe('TRUCK_FAR');
    expect((await a.act('COMPLETE', true).expect(201)).body.stage).toBe('COMPLETED');
    expect(await a.lastNote()).toMatch(/km from the drop point/);

    // At the stops there is no question, even with an old or slightly wrong position.
    const b = await trip();
    await b.act('START').expect(201);
    await b.at({ lat: 18.77, lng: 73.86 }, 300);
    await b.act('LOADED').expect(201);
    expect(await b.lastNote()).not.toMatch(/km from|not sending/);
    await b.act('START_DELIVERY').expect(201);
    // Far away, but the position is an hour old: the truck may well be there now, so say "can't see", not "far".
    await b.at({ lat: 19.0, lng: 73.1 }, 60);
    expect((await b.act('COMPLETE').expect(409)).body.code).toBe('LOCATION_UNKNOWN');
    // 4 km off by a phone that is only sure to 1.4 km.
    await b.at({ lat: 19.1136, lng: 72.908 }, 0, 1400);
    await b.act('COMPLETE').expect(201);
    expect(await b.lastNote()).not.toMatch(/km from|not sending/);
  });

  it('allows one live trip per driver and lets either side cancel before loading', async () => {
    const f = flow(http, sms);
    const sup = await f.supplier('Two Trips');
    const drv = await f.driver('Anil More');
    const a = await f.booking(sup, drv);
    const b = await f.booking(sup, drv, 19000, 2);
    await http().post(`${P}/bookings/${a.bookingId}/trip`).set(bearer(drv.token)).send({ action: 'START' }).expect(201);
    expect((await http().post(`${P}/bookings/${b.bookingId}/trip`).set(bearer(drv.token)).send({ action: 'START' }).expect(409)).body.code).toBe('OTHER_TRIP_ACTIVE');
    await http().patch(`${P}/bookings/${a.bookingId}/status`).set(bearer(sup.token)).send({ status: 'CANCELLED' }).expect(200);
    const t = (await http().get(`${P}/bookings/${a.bookingId}/track`).set(bearer(drv.token)).expect(200)).body;
    expect(t).toMatchObject({ status: 'CANCELLED', phase: 'DONE', truck: null, tracking: { live: false } });
    await http().post(`${P}/bookings/${b.bookingId}/trip`).set(bearer(drv.token)).send({ action: 'START' }).expect(201);
  });
});
