/**
 * Free road routes when Google is not set up: OSRM (OpenStreetMap) answers via a local stub.
 * Checks the stored road route, the truck → next stop line (legPolyline), the truck time factor, the
 * driver's truck type for the supplier card, and the fallback to a labelled estimate when OSRM fails.
 */
import { OSRM_STUB_PORT } from './free-routing-env';
import { after, before, describe, it } from 'node:test';
import { createServer, type Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { io } from 'socket.io-client';
import { bootApp, expect, type CapturingSms } from './helpers';
import { bearer, flow, P } from './flow';
import { decodePolyline, encodePolyline, metresApart } from '@goodskart/shared-types';

let app: INestApplication;
let sms: CapturingSms;
let http: Awaited<ReturnType<typeof bootApp>>['http'];
let stub: Server;
const calls: string[] = [];
let failAll = false;
let lineMode = false;
const POLY = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';

before(async () => {
  await new Promise<void>((resolve) => {
    stub = createServer((req, res) => {
      calls.push(req.url ?? '');
      if (failAll) return res.writeHead(503).end('{}');
      // Short legs (truck → stop) get a straight road with points every ~500 m, at 50 km/h by car.
      const m = /driving\/([\d.]+),([\d.]+);([\d.]+),([\d.]+)/.exec(req.url ?? '');
      if (m && lineMode) {
        const [a, b] = [{ lat: +m[2]!, lng: +m[1]! }, { lat: +m[4]!, lng: +m[3]! }];
        const metres = metresApart(a, b);
        const n = Math.max(2, Math.ceil(metres / 500));
        const pts = Array.from({ length: n + 1 }, (_, i) => ({ lat: a.lat + ((b.lat - a.lat) * i) / n, lng: a.lng + ((b.lng - a.lng) * i) / n }));
        return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ code: 'Ok', routes: [{ distance: metres, duration: metres / (50 / 3.6), geometry: encodePolyline(pts) }] }));
      }
      // 150 km, 2 h by car.
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ code: 'Ok', routes: [{ distance: 150_000, duration: 7200, geometry: POLY }] }));
    }).listen(OSRM_STUB_PORT, '127.0.0.1', () => resolve());
  });
  ({ app, sms, http } = await bootApp());
  await app.listen(0);
});
after(async () => {
  await app?.close();
  stub?.close();
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('free road routes (OSRM)', () => {
  it('Post Goods route card uses the road route, not the straight-line estimate', async () => {
    const sup = await flow(http, sms).supplier('Plan Route Supplier');
    await sleep(1100); // the public OSRM server allows about one call a second
    const plan = (await http().post(`${P}/maps/route`).set(bearer(sup.token)).send({ origin: { lat: 21.15, lng: 79.09 }, destination: { lat: 21.25, lng: 81.63 } }).expect(201)).body;
    expect(plan).toMatchObject({ source: 'road', routes: [{ distanceKm: 150, durationMinutes: 156, polyline: POLY, trafficAware: false }] });
    await sleep(1100);
  });

  it('gives the trip a road line, a truck → stop line and a truck-speed ETA', async () => {
    const f = flow(http, sms);
    const sup = await f.supplier('Free Route Supplier');
    const drv = await f.driver('Free Route Driver');
    const { bookingId } = await f.booking(sup, drv);

    const t0 = (await http().get(`${P}/bookings/${bookingId}/track`).set(bearer(sup.token)).expect(200)).body;
    expect(t0.route).toEqual({ distanceKm: 150, durationMinutes: 156, polyline: POLY, source: 'road' });
    expect(t0.legPolyline).toBe(null);
    expect(t0.driver.truckType).toBeTruthy();
    expect(calls[0]).toMatch(/^\/route\/v1\/driving\/[\d.]+,[\d.]+;[\d.]+,[\d.]+\?overview=simplified&geometries=polyline/);

    // Stored on the booking: no second call for the main route.
    const n = calls.length;
    await http().get(`${P}/bookings/${bookingId}/track`).set(bearer(sup.token)).expect(200);
    expect(calls.length).toBe(n);

    await http().post(`${P}/bookings/${bookingId}/trip`).set(bearer(drv.token)).send({ action: 'START' }).expect(201);
    await sleep(1100); // the public OSRM server allows about one call a second
    const fix = (await http().post(`${P}/bookings/${bookingId}/location`).set(bearer(drv.token)).send({ lat: 18.6, lng: 73.9, accuracyM: 10 })).body;
    const t1 = fix.track ?? (await http().get(`${P}/bookings/${bookingId}/track`).set(bearer(sup.token)).expect(200)).body;
    expect(t1).toMatchObject({ phase: 'TO_PICKUP', etaSource: 'road', distanceLeftKm: 150, etaMinutes: 156, legPolyline: POLY, truck: { lat: 18.6, lng: 73.9 } });
  });

  it('falls back to a labelled straight-line estimate when OSRM is down', async () => {
    const f = flow(http, sms);
    const sup = await f.supplier('Fallback Supplier');
    const drv = await f.driver('Fallback Driver');
    const { bookingId } = await f.booking(sup, drv);
    await http().post(`${P}/bookings/${bookingId}/trip`).set(bearer(drv.token)).send({ action: 'START' }).expect(201);
    failAll = true;
    await sleep(1100);
    await http().post(`${P}/bookings/${bookingId}/location`).set(bearer(drv.token)).send({ lat: 18.55, lng: 73.95, accuracyM: 10 }).expect(201);
    const t = (await http().get(`${P}/bookings/${bookingId}/track`).set(bearer(sup.token)).expect(200)).body;
    expect(t).toMatchObject({ etaSource: 'estimate', legPolyline: null, truck: { lat: 18.55 } });
    failAll = false;
  });

  it('keeps pushing the truck to the supplier when a browser sends a fix every half second', async () => {
    const f = flow(http, sms);
    const sup = await f.supplier('Push Supplier');
    const drv = await f.driver('Push Driver');
    const { bookingId } = await f.booking(sup, drv);
    await http().post(`${P}/bookings/${bookingId}/trip`).set(bearer(drv.token)).send({ action: 'START' }).expect(201);
    const port = app.getHttpServer().address().port;
    const s = io(`http://127.0.0.1:${port}/tracking`, { transports: ['websocket'], auth: { token: sup.token }, reconnection: false, forceNew: true });
    await new Promise<void>((resolve, reject) => { s.on('connect', () => resolve()); s.on('connect_error', reject); });
    expect((await s.timeout(5000).emitWithAck('track:join', { bookingId })).ok).toBe(true);
    const seen: number[] = [];
    s.on('track:update', (t: { truck: { lat: number } | null }) => t.truck && seen.push(t.truck.lat));
    // 8 fixes, 0.5 s apart, ~100 m each (before the fix only the first one ever reached the supplier).
    for (let i = 0; i < 8; i++) {
      await http().post(`${P}/bookings/${bookingId}/location`).set(bearer(drv.token)).send({ lat: 18.6 - i * 0.001, lng: 73.9, accuracyM: 10 }).expect(201);
      await sleep(500);
    }
    await sleep(300);
    s.close();
    expect(seen.length).toBeGreaterThan(2);
    expect(18.596).toBeGreaterThan(Math.min(...seen));
  });

  it('counts the ETA down as the truck moves, trims the road line at the truck and says "arriving" once', async () => {
    const f = flow(http, sms);
    const sup = await f.supplier('Countdown Supplier');
    const drv = await f.driver('Countdown Driver');
    const { bookingId } = await f.booking(sup, drv);
    lineMode = true;
    try {
      const t0 = (await http().get(`${P}/bookings/${bookingId}/track`).set(bearer(sup.token)).expect(200)).body;
      const pk = { lat: t0.pickup.lat as number, lng: t0.pickup.lng as number };
      await http().post(`${P}/bookings/${bookingId}/trip`).set(bearer(drv.token)).send({ action: 'START' }).expect(201);
      const at = (dLat: number) => ({ lat: pk.lat + dLat, lng: pk.lng });
      const send = async (dLat: number) => {
        await sleep(1100);
        await http().post(`${P}/bookings/${bookingId}/location`).set(bearer(drv.token)).send({ ...at(dLat), accuracyM: 10 }).expect(201);
        return (await http().get(`${P}/bookings/${bookingId}/track`).set(bearer(sup.token)).expect(200)).body;
      };
      const titles = async () => ((await http().get(`${P}/notifications`).set(bearer(sup.token)).expect(200)).body as { title: string }[]).map((x) => x.title);

      // ~7.8 km north of the pickup: 7.8 km at 50 km/h x1.3 for a truck ≈ 12 min.
      const t1 = await send(0.07);
      expect(t1).toMatchObject({ phase: 'TO_PICKUP', etaSource: 'road' });
      expect(0.3).toBeGreaterThan(Math.abs(t1.distanceLeftKm - 7.8));
      expect(t1.etaMinutes).toBe(12);
      expect(new Date(t1.etaAt).getTime()).toBeGreaterThan(Date.now() + 10 * 60_000);
      expect((await titles()).includes('Truck arriving at pickup')).toBe(false);

      // 0.8 km on, same road line (no new route): distance and time drop, the line now starts at the truck.
      const calls1 = calls.length;
      const t2 = await send(0.0628);
      expect(calls.length).toBe(calls1);
      expect(t1.distanceLeftKm).toBeGreaterThan(t2.distanceLeftKm);
      expect(t2.distanceLeftKm).toBeGreaterThan(6.6);
      expect(t2.etaMinutes).toBe(11);
      const first = decodePolyline(t2.legPolyline)[0]!;
      expect(5).toBeGreaterThan(metresApart(first, at(0.0628)));

      // Under 10 minutes away: one "arriving" note for the supplier, not one per fix.
      const t3 = await send(0.054);
      expect(11).toBeGreaterThan(t3.etaMinutes);
      await send(0.05);
      const got = (await titles()).filter((x) => x === 'Truck arriving at pickup');
      expect(got.length).toBe(1);

      // The free router fails for a moment: the last road line is kept and scaled, not a straight-line guess.
      failAll = true;
      const t5 = await send(0.04);
      expect(t5.etaSource).toBe('road');
      expect(t5.legPolyline).toBeTruthy();
      failAll = false;
    } finally {
      lineMode = false;
      failAll = false;
    }
  });
});
