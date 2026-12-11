/**
 * Google Routes adapter against a local stub that answers like routes.googleapis.com computeRoutes.
 * Checks the request (key header, field mask, traffic preference), stored route, live ETA, and the fallback
 * to a labelled estimate when Google fails.
 */
import { ROUTES_STUB_PORT } from './maps-env-google';
import { after, before, describe, it } from 'node:test';
import { createServer, type Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { bootApp, expect, type CapturingSms } from './helpers';
import { bearer, flow, P } from './flow';

let app: INestApplication;
let sms: CapturingSms;
let http: Awaited<ReturnType<typeof bootApp>>['http'];
let stub: Server;
const calls: { key: string; mask: string; body: any }[] = [];
const placeCalls: any[] = [];
let failNext = 0;
// "_p~iF~ps|U_ulLnnqC_mqNvxq`@" is Google's documented sample polyline.
const POLY = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';

before(async () => {
  await new Promise<void>((resolve) => {
    stub = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        const url = new URL(req.url ?? '/', 'http://x');
        const json = (code: number, b: unknown) => res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(b));
        // Places API (New) and Geocoding API, answering like Google does.
        if (url.pathname === '/v1/places:autocomplete') {
          const b = JSON.parse(raw || '{}');
          placeCalls.push({ path: url.pathname, key: String(req.headers['x-goog-api-key']), body: b });
          if (b.input === '411001') return json(200, {});
          return json(200, { suggestions: [{ placePrediction: { placeId: 'ChIJ_test_chakan', text: { text: 'Chakan MIDC, Pune, Maharashtra, India' }, structuredFormat: { mainText: { text: 'Chakan MIDC' }, secondaryText: { text: 'Pune, Maharashtra, India' } } } }, { queryPrediction: { text: { text: 'chakan' } } }] });
        }
        if (url.pathname.startsWith('/v1/places/')) {
          placeCalls.push({ path: url.pathname, key: String(req.headers['x-goog-api-key']), mask: String(req.headers['x-goog-fieldmask']), query: Object.fromEntries(url.searchParams) });
          if (url.pathname.endsWith('ChIJ_test_london')) return json(200, { formattedAddress: 'London, UK', location: { latitude: 51.5, longitude: -0.12 }, addressComponents: [{ longText: 'United Kingdom', shortText: 'GB', types: ['country'] }] });
          return json(200, {
            formattedAddress: 'Chakan MIDC Phase 2, Chakan, Maharashtra 410501, India',
            displayName: { text: 'Chakan MIDC' },
            location: { latitude: 18.7606, longitude: 73.8636 },
            addressComponents: [
              { longText: 'Chakan', shortText: 'Chakan', types: ['locality', 'political'] },
              { longText: 'Maharashtra', shortText: 'MH', types: ['administrative_area_level_1', 'political'] },
              { longText: 'India', shortText: 'IN', types: ['country', 'political'] },
              { longText: '410501', shortText: '410501', types: ['postal_code'] },
            ],
          });
        }
        if (url.pathname === '/maps/api/geocode/json') {
          placeCalls.push({ path: url.pathname, key: url.searchParams.get('key') ?? '', query: Object.fromEntries(url.searchParams) });
          const comp = (types: string[], long: string, short = long) => ({ long_name: long, short_name: short, types });
          if (url.searchParams.get('components')?.includes('411001')) {
            return json(200, { status: 'OK', results: [{ formatted_address: 'Pune, Maharashtra 411001, India', geometry: { location: { lat: 18.5204, lng: 73.8567 } }, address_components: [comp(['locality'], 'Pune'), comp(['administrative_area_level_1'], 'Maharashtra', 'MH'), comp(['postal_code'], '411001'), comp(['country'], 'India', 'IN')] }] });
          }
          return json(200, { status: 'OK', results: [{ formatted_address: 'Hinjewadi Phase 1, Pimpri-Chinchwad, Maharashtra 411057, India', geometry: { location: { lat: 18.59, lng: 73.74 } }, address_components: [comp(['locality'], 'Pimpri-Chinchwad'), comp(['administrative_area_level_1'], 'Maharashtra', 'MH'), comp(['postal_code'], '411057'), comp(['country'], 'India', 'IN')] }] });
        }
        const body = JSON.parse(raw || '{}');
        if (body.computeAlternativeRoutes) {
          calls.push({ key: String(req.headers['x-goog-api-key']), mask: String(req.headers['x-goog-fieldmask']), body });
          return json(200, {
            routes: [
              { distanceMeters: 148_900, duration: '10800s', staticDuration: '9000s', description: 'Mumbai-Pune Expy', polyline: { encodedPolyline: POLY }, travelAdvisory: { tollInfo: { estimatedPrice: [{ currencyCode: 'INR', units: '320', nanos: 500000000 }] } } },
              { distanceMeters: 156_200, duration: '12600s', staticDuration: '11000s', description: 'NH48', polyline: { encodedPolyline: POLY } },
            ],
          });
        }
        calls.push({ key: String(req.headers['x-goog-api-key']), mask: String(req.headers['x-goog-fieldmask']), body });
        if (failNext > 0) {
          failNext--;
          return res.writeHead(403, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: { code: 403, message: 'API key not valid', status: 'PERMISSION_DENIED' } }));
        }
        const live = body.routingPreference === 'TRAFFIC_AWARE';
        const route: Record<string, unknown> = { distanceMeters: live ? 84_250 : 151_400, duration: live ? '7380s' : '11520s' };
        if (String(req.headers['x-goog-fieldmask']).includes('polyline')) route.polyline = { encodedPolyline: POLY };
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ routes: [route] }));
      });
    }).listen(ROUTES_STUB_PORT, '127.0.0.1', () => resolve());
  });
  ({ app, sms, http } = await bootApp());
});
after(async () => {
  await app?.close();
  stub?.close();
});

describe('Google Routes (stub)', () => {
  it('uses road distance for loads, stores the trip route and gives a traffic-aware ETA', async () => {
    const f = flow(http, sms);
    const sup = await f.supplier('Maps Test');
    const drv = await f.driver('Vijay Jadhav');
    expect((await http().get(`${P}/maps/config`).set(bearer(sup.token)).expect(200)).body).toEqual({ provider: 'google', routing: true, places: true });
    const { load, bookingId } = await f.booking(sup, drv);
    expect(load.distanceKm).toBe(151);
    expect(calls[0]).toMatchObject({ key: 'e2e-server-key', body: { travelMode: 'DRIVE', routingPreference: 'TRAFFIC_UNAWARE', regionCode: 'IN' } });
    expect(calls[0]!.mask).toBe('routes.distanceMeters,routes.duration');

    const t0 = (await http().get(`${P}/bookings/${bookingId}/track`).set(bearer(sup.token)).expect(200)).body;
    expect(t0.route).toEqual({ distanceKm: 151, durationMinutes: 192, polyline: POLY, source: 'google' });
    const n = calls.length;
    await http().get(`${P}/bookings/${bookingId}/track`).set(bearer(drv.token)).expect(200);
    expect(calls.length).toBe(n); // stored on the booking, not asked again

    await http().post(`${P}/bookings/${bookingId}/trip`).set(bearer(drv.token)).send({ action: 'START' }).expect(201);
    await http().post(`${P}/bookings/${bookingId}/location`).set(bearer(drv.token)).send({ lat: 18.9, lng: 73.4 }).expect(201);
    const t1 = (await http().get(`${P}/bookings/${bookingId}/track`).set(bearer(sup.token)).expect(200)).body;
    expect(t1).toMatchObject({ phase: 'TO_PICKUP', distanceLeftKm: 84, etaMinutes: 123, etaSource: 'google' });
    expect(calls[calls.length - 1]!.body.routingPreference).toBe('TRAFFIC_AWARE');
  });

  it('falls back to a labelled estimate when Google fails', async () => {
    const f = flow(http, sms);
    const sup = await f.supplier('Maps Fallback');
    failNext = 1;
    const load = (await http().post(`${P}/loads`).set(bearer(sup.token)).send({ pickupAddress: 'Gate 2, Ranjangaon', pickupCity: 'Pune', pickupState: 'Maharashtra', dropAddress: 'Plot 4, Waluj MIDC', dropCity: 'Aurangabad', dropState: 'Maharashtra', pickupDate: new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10), goodsCategory: 'FMCG', weightTonnes: 5, offerRupees: 15000 }).expect(201)).body;
    expect(load.distanceKm).toBeGreaterThan(150); // straight line x1.3, not Google's
  });

  it('address search, place details, PIN codes, map taps and route options go through the server key', async () => {
    const f = flow(http, sms);
    const sup = await f.supplier('Places Test');
    const auth = bearer(sup.token);
    const sugg = (await http().post(`${P}/maps/places/autocomplete`).set(auth).send({ input: 'chakan', sessionToken: 'sess_ABCdef123456', near: { lat: 18.5, lng: 73.8 } }).expect(201)).body;
    expect(sugg).toEqual([{ id: 'ChIJ_test_chakan', main: 'Chakan MIDC', secondary: 'Pune, Maharashtra, India', source: 'google' }]);
    expect(placeCalls[0]).toMatchObject({ key: 'e2e-server-key', body: { input: 'chakan', sessionToken: 'sess_ABCdef123456', includedRegionCodes: ['in'], locationBias: { circle: { center: { latitude: 18.5, longitude: 73.8 } } } } });

    const place = (await http().get(`${P}/maps/places/ChIJ_test_chakan`).set(auth).query({ sessionToken: 'sess_ABCdef123456' }).expect(200)).body;
    expect(place).toEqual({ lat: 18.7606, lng: 73.8636, address: 'Chakan MIDC Phase 2, Chakan, Maharashtra 410501', city: 'Chakan', state: 'Maharashtra', pincode: '410501', source: 'google', approximate: false });
    const det = placeCalls.find((c) => c.path === '/v1/places/ChIJ_test_chakan');
    expect(det).toMatchObject({ mask: 'id,formattedAddress,location,addressComponents,displayName', query: { sessionToken: 'sess_ABCdef123456', regionCode: 'in' } });

    // Outside India is refused.
    expect((await http().get(`${P}/maps/places/ChIJ_test_london`).set(auth).expect(400)).body.code).toBe('OUTSIDE_INDIA');

    // A bare PIN code that Places doesn't know falls through to the Geocoding API.
    const pin = (await http().post(`${P}/maps/places/autocomplete`).set(auth).send({ input: '411001' }).expect(201)).body;
    expect(pin[0].id).toBe('pin:411001');
    expect((await http().get(`${P}/maps/places/pin:411001`).set(auth).expect(200)).body).toMatchObject({ city: 'Pune', pincode: '411001', lat: 18.5204 });

    // Map tap: the tapped point is kept, the address comes from Geocoding.
    const tap = (await http().get(`${P}/maps/reverse`).set(auth).query({ lat: 18.591, lng: 73.739 }).expect(200)).body;
    expect(tap).toMatchObject({ lat: 18.591, lng: 73.739, city: 'Pimpri-Chinchwad', pincode: '411057', source: 'google', approximate: false });

    // Route options: traffic-aware, alternatives, tolls (paise).
    const plan = (await http().post(`${P}/maps/route`).set(auth).send({ origin: { lat: 19.07, lng: 72.88 }, destination: { lat: 18.52, lng: 73.86 } }).expect(201)).body;
    expect(plan.source).toBe('google');
    expect(plan.routes).toHaveLength(2);
    expect(plan.routes[0]).toEqual({ distanceKm: 149, durationMinutes: 180, staticDurationMinutes: 150, polyline: POLY, label: 'Mumbai-Pune Expy', tolls: { amount: 32050, currency: 'INR' }, trafficAware: true });
    expect(plan.routes[1].tolls).toBeNull();
    const rc = calls[calls.length - 1]!;
    expect(rc.body).toMatchObject({ routingPreference: 'TRAFFIC_AWARE', computeAlternativeRoutes: true, extraComputations: ['TOLLS'] });
    expect(rc.mask.includes('routes.travelAdvisory.tollInfo')).toBe(true);
  });
});
