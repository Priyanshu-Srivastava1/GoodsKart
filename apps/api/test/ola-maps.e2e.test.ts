/**
 * Address search with Ola Maps (a local stub). Ola writes the country as "India", not Google's "IN": every picked
 * suggestion used to be refused with 400 "Choose a place in India".
 */
import { OLA_STUB_PORT } from './ola-maps-env';
import { after, before, describe, it } from 'node:test';
import { createServer, type Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { bootApp, expect, type CapturingSms } from './helpers';
import { bearer, flow, P } from './flow';

let app: INestApplication;
let sms: CapturingSms;
let http: Awaited<ReturnType<typeof bootApp>>['http'];
let stub: Server;
let country = 'India';
const comp = (types: string[], name: string) => ({ types, short_name: name, long_name: name });
const parts = () => [comp(['country'], country), comp(['administrative_area_level_1'], 'Bihar'), comp(['locality'], 'Muzaffarpur'), comp(['postal_code'], '842003')];
const location = { lat: 26.1209, lng: 85.3647 };

before(async () => {
  await new Promise<void>((resolve) => {
    stub = createServer((req, res) => {
      const path = (req.url ?? '').split('?')[0];
      const body =
        path === '/places/v1/autocomplete'
          ? { predictions: [{ place_id: 'ola-platform:abc123', structured_formatting: { main_text: 'Bairiya', secondary_text: 'Muzaffarpur, Bihar' }, geometry: { location } }] }
          : path === '/places/v1/details'
            ? { result: { name: 'Bairiya', formatted_address: 'Bairiya, Muzaffarpur, Bihar, 842003, India', geometry: { location }, address_components: parts() } }
            : { results: [{ formatted_address: 'Station Road, Muzaffarpur, Bihar, 842003, India', address_components: parts() }] };
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    }).listen(OLA_STUB_PORT, '127.0.0.1', () => resolve());
  });
  ({ app, sms, http } = await bootApp());
});
after(async () => {
  await app?.close();
  stub?.close();
});

describe('Ola Maps places', () => {
  it('opens a picked suggestion, and an address on the map, in English and Hindi', async () => {
    const sup = await flow(http, sms).supplier('Ola Supplier');
    const list = (await http().post(`${P}/maps/places/autocomplete`).set(bearer(sup.token)).send({ input: 'Bairiya' })).body;
    expect(list[0]).toMatchObject({ source: 'ola', main: 'Bairiya' });
    const open = () => http().get(`${P}/maps/places/${encodeURIComponent(list[0].id)}`).set(bearer(sup.token));
    for (const name of ['India', 'भारत']) {
      country = name;
      expect((await open().expect(200)).body).toMatchObject({ source: 'ola', city: 'Muzaffarpur', state: 'Bihar', pincode: '842003', approximate: false, ...location });
      expect((await http().get(`${P}/maps/reverse`).query(location).set(bearer(sup.token)).expect(200)).body).toMatchObject({ source: 'ola', address: 'Station Road, Muzaffarpur, Bihar, 842003' });
    }
    country = 'Nepal';
    expect((await open().expect(400)).body.code).toBe('OUTSIDE_INDIA');
  });
});
