/**
 * Maps module without Google keys (the state Ved runs today): address search falls back to the built-in city
 * list, map taps give the nearest city (marked approximate), routes are labelled estimates. Plus PostGIS:
 * nearby loads from the browser's GPS point, return loads along the way home, and GPS sanity checks.
 */
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import { addDaysISO, todayIST } from '@goodskart/validation';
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

const post = (token: string, body: Record<string, unknown>) =>
  http()
    .post(`${P}/loads`)
    .set(bearer(token))
    .send({ pickupDate: addDaysISO(todayIST(), 1), goodsCategory: 'FMCG', weightTonnes: 6, offerRupees: 14000, ...body })
    .expect(201)
    .then((r) => r.body);

describe('Maps module without Google keys', () => {
  it('search, place, reverse and route fall back honestly', async () => {
    const f = flow(http, sms);
    const sup = await f.supplier('Maps Fallback');
    const auth = bearer(sup.token);
    expect((await http().get(`${P}/maps/config`).set(auth).expect(200)).body).toEqual({ provider: 'none', routing: false, places: false });

    const s = (await http().post(`${P}/maps/places/autocomplete`).set(auth).send({ input: 'pun' }).expect(201)).body;
    expect(s[0]).toEqual({ id: 'city:Pune|Maharashtra', main: 'Pune', secondary: 'Maharashtra', source: 'cities' });

    const p = (await http().get(`${P}/maps/places/${encodeURIComponent(s[0].id)}`).set(auth).expect(200)).body;
    expect(p).toMatchObject({ city: 'Pune', state: 'Maharashtra', source: 'cities', approximate: true });

    const r = (await http().get(`${P}/maps/reverse`).set(auth).query({ lat: 18.6, lng: 73.9 }).expect(200)).body;
    expect(r).toMatchObject({ lat: 18.6, lng: 73.9, city: 'Pune', source: 'cities', approximate: true });

    // Google place ids are refused without the server key, never faked.
    const no = (await http().get(`${P}/maps/places/ChIJARFGZy6_wjsRQ-Oenb9DjYI`).set(auth).expect(400)).body;
    expect(no.code).toBe('MAPS_NOT_CONFIGURED');

    const plan = (await http().post(`${P}/maps/route`).set(auth).send({ origin: { lat: 18.52, lng: 73.86 }, destination: { lat: 19.08, lng: 72.88 } }).expect(201)).body;
    expect(plan.source).toBe('estimate');
    expect(plan.routes).toHaveLength(1);
    expect(plan.routes[0]).toMatchObject({ polyline: null, tolls: null, trafficAware: false });

    await http().post(`${P}/maps/route`).set(auth).send({ origin: { lat: 51.5, lng: -0.1 }, destination: { lat: 19, lng: 72.8 } }).expect(400);
  });

  it('nearby loads use the GPS point; return loads follow the way home in the right direction', async () => {
    const f = flow(http, sms);
    const sup = await f.supplier('Return Loads');
    const drv = await f.driver('Ramesh Pawar', 'Pune');
    // Lonavala → Pune (on the way back from Mumbai to Pune) and Pune → Mumbai (wrong direction).
    const along = await post(sup.token, { pickupAddress: 'Plot 7, Lonavala', pickupCity: 'Lonavala', pickupState: 'Maharashtra', pickupLat: 18.7546, pickupLng: 73.4062, dropAddress: 'Hadapsar, Pune', dropCity: 'Pune', dropState: 'Maharashtra', dropLat: 18.5089, dropLng: 73.926 });
    const wrongWay = await post(sup.token, { pickupAddress: 'Chakan MIDC', pickupCity: 'Pune', pickupState: 'Maharashtra', pickupLat: 18.76, pickupLng: 73.86, dropAddress: 'Vashi, Navi Mumbai', dropCity: 'Navi Mumbai', dropState: 'Maharashtra', dropLat: 19.077, dropLng: 72.998, weightTonnes: 5 });
    const tooHeavy = await post(sup.token, { pickupAddress: 'Khopoli', pickupCity: 'Khopoli', pickupState: 'Maharashtra', pickupLat: 18.79, pickupLng: 73.34, dropAddress: 'Pimpri', dropCity: 'Pune', dropState: 'Maharashtra', dropLat: 18.63, dropLng: 73.8, weightTonnes: 25 });
    expect(along.pickup).toMatchObject({ city: 'Lonavala', lat: 18.7546 });

    // Near me from the browser's position (Lonavala), not the stored location.
    const near = (await http().get(`${P}/loads`).set(bearer(drv.token)).query({ lat: 18.75, lng: 73.4, radiusKm: 20, sort: 'nearest' }).expect(200)).body;
    expect(near.items.some((l: { id: string }) => l.id === along.id)).toBe(true);
    expect(near.items.find((l: { id: string }) => l.id === along.id).distanceFromYouKm <= 5).toBe(true);
    expect(near.items.some((l: { id: string }) => l.id === wrongWay.id)).toBe(false);

    // Way back: from Mumbai (GPS) to home (Pune).
    const ret = (await http().get(`${P}/loads/return`).set(bearer(drv.token)).query({ fromLat: 19.076, fromLng: 72.8777, corridorKm: 30 }).expect(200)).body;
    expect(ret.to).toMatchObject({ label: 'Pune' });
    expect(ret.corridor).toMatchObject({ source: 'estimate', polyline: null });
    const ids = ret.items.map((l: { id: string }) => l.id);
    expect(ids.includes(along.id)).toBe(true);
    expect(ids.includes(wrongWay.id)).toBe(false);
    expect(ids.includes(tooHeavy.id)).toBe(false);
    const hit = ret.items.find((l: { id: string }) => l.id === along.id);
    expect(hit.offRouteKm <= 30).toBe(true);
    expect(typeof hit.detourKm).toBe('number');

    const there = (await http().get(`${P}/loads/return`).set(bearer(drv.token)).query({ fromLat: 18.52, fromLng: 73.86 }).expect(400)).body;
    expect(there.code).toBe('ALREADY_THERE');
  });

  it('ignores impossible GPS jumps during a live trip', async () => {
    const f = flow(http, sms);
    const sup = await f.supplier('GPS Check');
    const drv = await f.driver('Suresh Kale');
    const { bookingId } = await f.booking(sup, drv);
    await http().post(`${P}/bookings/${bookingId}/trip`).set(bearer(drv.token)).send({ action: 'START' }).expect(201);
    const t0 = Date.now() - 120_000;
    await http().post(`${P}/bookings/${bookingId}/location`).set(bearer(drv.token)).send({ lat: 18.6, lng: 73.8, at: new Date(t0).toISOString() }).expect(201);
    // 300 km one minute later: bad fix, ignored.
    await http().post(`${P}/bookings/${bookingId}/location`).set(bearer(drv.token)).send({ lat: 21.1, lng: 73.8, at: new Date(t0 + 60_000).toISOString() }).expect(201);
    // Very coarse fix: ignored.
    await http().post(`${P}/bookings/${bookingId}/location`).set(bearer(drv.token)).send({ lat: 18.61, lng: 73.81, accuracyM: 5000, at: new Date(t0 + 90_000).toISOString() }).expect(201);
    // Outside India (a broken GPS reporting 0,0): ignored.
    await http().post(`${P}/bookings/${bookingId}/location`).set(bearer(drv.token)).send({ lat: 0, lng: 0, at: new Date(t0 + 100_000).toISOString() }).expect(201);
    const t = (await http().get(`${P}/bookings/${bookingId}/track`).set(bearer(sup.token)).expect(200)).body;
    expect(t.truck).toMatchObject({ lat: 18.6, lng: 73.8 });
    // A stranger can't see it.
    const other = await f.supplier('Stranger');
    await http().get(`${P}/bookings/${bookingId}/track`).set(bearer(other.token)).expect(404);
  });
});
