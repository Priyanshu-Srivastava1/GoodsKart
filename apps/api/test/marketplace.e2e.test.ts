import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import { estimateFreight, suggestTruckType } from '@goodskart/shared-types';
import { addDaysISO, todayIST } from '@goodskart/validation';
import { bootApp, expect, fresh, PNG, type CapturingSms } from './helpers';

const P = '/api/v1';
let app: INestApplication;
let sms: CapturingSms;
let http: Awaited<ReturnType<typeof bootApp>>['http'];
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const tomorrow = addDaysISO(todayIST(), 1);

before(async () => {
  ({ app, sms, http } = await bootApp());
});
after(async () => {
  await app?.close();
});

async function login(phone: string) {
  await http().post(`${P}/auth/otp/request`).send({ phone }).expect(200);
  return (await http().post(`${P}/auth/otp/verify`).send({ phone, code: sms.codes.get(phone) }).expect(200)).body;
}
async function adminToken() {
  const r = await http().post(`${P}/auth/admin/login`).send({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }).expect(200);
  return r.body.accessToken as string;
}
async function supplier(name: string) {
  const s = await login(fresh.phone());
  await http().patch(`${P}/me`).set(bearer(s.accessToken)).send({ name: `${name} Owner` }).expect(200);
  const t = (await http().post(`${P}/me/role`).set(bearer(s.accessToken)).send({ role: 'SUPPLIER' }).expect(201)).body.accessToken as string;
  await http().put(`${P}/me/supplier-profile`).set(bearer(t)).send({ businessName: `${name} (e2e)`, goodsCategory: 'FMCG' }).expect(200);
  return { token: t, userId: s.user.id as string };
}
async function driver(name: string, base: string, truck: { truckType: string; capacityTonnes: number }, verify = true) {
  const s = await login(fresh.phone());
  await http().patch(`${P}/me`).set(bearer(s.accessToken)).send({ name }).expect(200);
  const t = (await http().post(`${P}/me/role`).set(bearer(s.accessToken)).send({ role: 'DRIVER' }).expect(201)).body.accessToken as string;
  await http().put(`${P}/me/driver-profile`).set(bearer(t)).send({ licenseNumber: fresh.licence(), baseCity: base, baseState: 'Maharashtra' }).expect(200);
  const v = (await http().post(`${P}/me/vehicles`).set(bearer(t)).send({ registrationNumber: fresh.reg(), ...truck }).expect(201)).body;
  // Verifying a driver approves only trucks with RC evidence, so upload the RC first.
  if (verify) await http().post(`${P}/me/documents`).set(bearer(t)).field('type', 'VEHICLE_RC').field('vehicleId', v.id).attach('file', PNG, { filename: 'rc.png', contentType: 'image/png' }).expect(201);
  if (verify) await http().post(`${P}/me/documents`).set(bearer(t)).field('type', 'DRIVING_LICENCE').attach('file', PNG, { filename: 'dl.png', contentType: 'image/png' }).expect(201);
  if (verify) await http().patch(`${P}/admin/users/${s.user.id}/kyc`).set(bearer(await adminToken())).send({ status: 'VERIFIED' }).expect(200);
  return { token: t, userId: s.user.id as string, vehicleId: v.id as string };
}

const loadBody = (over: Record<string, unknown> = {}) => ({
  pickupAddress: `Plot ${Math.floor(Math.random() * 1e6)}, Chakan MIDC`,
  pickupCity: 'Pune',
  pickupState: 'Maharashtra',
  pickupPincode: '410501',
  dropAddress: 'Gala 12, Bhiwandi',
  dropCity: 'Bhiwandi',
  dropState: 'Maharashtra',
  pickupDate: tomorrow,
  goodsCategory: 'FMCG',
  goodsDescription: 'Packaged biscuits, 600 cartons',
  weightTonnes: 7.5,
  lengthFt: 18,
  widthFt: 7,
  heightFt: 7,
  loadingInstructions: 'Dock 3, forklift available',
  unloadingInstructions: 'Call 30 min before arrival',
  offerRupees: 18000,
  ...over,
});

describe('truck types by wheels', () => {
  const near = { city: 'Pune', state: 'Maharashtra', pageSize: 50 };

  it('every wheel type can be added, asked for and found', async () => {
    const sup = await supplier('Wheel Traders');
    const d = await driver('Wheel Driver', 'Pune', { truckType: 'WHEEL_6', capacityTonnes: 10 });
    for (const [truckType, t] of [['WHEEL_6', 10], ['WHEEL_10', 18], ['WHEEL_12', 25], ['WHEEL_14', 30], ['WHEEL_16', 35], ['WHEEL_18', 36], ['WHEEL_22', 40]] as const) {
      await http().patch(`${P}/me/vehicles/${d.vehicleId}`).set(bearer(d.token)).send({ truckType, capacityTonnes: t }).expect(200);
      const load = (await http().post(`${P}/loads`).set(bearer(sup.token)).send(loadBody({ weightTonnes: t, truckType })).expect(201)).body;
      expect(load.truckType).toBe(truckType);
      const market = (await http().get(`${P}/loads`).set(bearer(d.token)).query({ fitsMyTrucks: 'true', search: load.code }).expect(200)).body;
      expect(market.items.map((l: { id: string }) => l.id)).toEqual([load.id]);
      const found = (await http().get(`${P}/trucks/search`).set(bearer(sup.token)).query({ ...near, truckType, minCapacity: t }).expect(200)).body;
      expect(found.items.some((x: { vehicleId: string }) => x.vehicleId === d.vehicleId)).toBe(true);
    }
    // The last load wants 22 wheels: a 10 wheeler neither sees it nor can take it.
    const big = (await http().post(`${P}/loads`).set(bearer(sup.token)).send(loadBody({ weightTonnes: 15, truckType: 'WHEEL_22' })).expect(201)).body;
    await http().patch(`${P}/me/vehicles/${d.vehicleId}`).set(bearer(d.token)).send({ truckType: 'WHEEL_10', capacityTonnes: 18 }).expect(200);
    expect((await http().get(`${P}/loads`).set(bearer(d.token)).query({ fitsMyTrucks: 'true', search: big.code }).expect(200)).body.items).toEqual([]);
    expect((await http().post(`${P}/loads/${big.id}/accept`).set(bearer(d.token)).send({}).expect(400)).body.code).toBe('VEHICLE_TYPE');
  });

  it('a truck saved with an old type still gets loads asked for by wheels, and the other way round', async () => {
    const sup = await supplier('Old Type Traders');
    const old = await driver('Old Type Driver', 'Pune', { truckType: 'TRUCK_19FT', capacityTonnes: 9 });
    const six = (await http().post(`${P}/loads`).set(bearer(sup.token)).send(loadBody({ truckType: 'WHEEL_6' })).expect(201)).body;
    const ten = (await http().post(`${P}/loads`).set(bearer(sup.token)).send(loadBody({ truckType: 'WHEEL_10' })).expect(201)).body;
    const oldLoad = (await http().post(`${P}/loads`).set(bearer(sup.token)).send(loadBody({ truckType: 'LCV_14FT', weightTonnes: 4 })).expect(201)).body;
    const seen = async (code: string) => (await http().get(`${P}/loads`).set(bearer(old.token)).query({ fitsMyTrucks: 'true', search: code }).expect(200)).body.total;
    expect(await seen(six.code)).toBe(1);
    expect(await seen(ten.code)).toBe(0);
    expect(await seen(oldLoad.code)).toBe(0);
    const found = (await http().get(`${P}/trucks/search`).set(bearer(sup.token)).query({ ...near, truckType: 'WHEEL_6' }).expect(200)).body;
    expect(found.items.some((x: { vehicleId: string }) => x.vehicleId === old.vehicleId)).toBe(true);
    await http().post(`${P}/loads/${six.id}/accept`).set(bearer(old.token)).send({}).expect(200);

    await http().patch(`${P}/me/vehicles/${old.vehicleId}`).set(bearer(old.token)).send({ truckType: 'WHEEL_6' }).expect(200);
    expect(await seen(oldLoad.code)).toBe(1);
  });
});

describe('truck size', () => {
  it('refuses a load on a truck type that is too small, and never suggests a tanker', async () => {
    const sup = await supplier('Size Traders');
    const small = await http().post(`${P}/loads`).set(bearer(sup.token)).send(loadBody({ weightTonnes: 2, truckType: 'MINI_TRUCK' })).expect(400);
    expect(JSON.stringify(small.body)).toMatch(/too small/);
    await http().post(`${P}/loads`).set(bearer(sup.token)).send(loadBody({ weightTonnes: 2, truckType: 'LCV_14FT' })).expect(201);
    expect([0.8, 2, 9, 14, 20, 28, 45].map(suggestTruckType)).toEqual(['MINI_TRUCK', 'LCV_14FT', 'WHEEL_6', 'WHEEL_10', 'WHEEL_12', 'WHEEL_14', 'WHEEL_22']);
    // The server's own estimate for "Any truck" uses the same choice.
    const any = (await http().post(`${P}/loads`).set(bearer(sup.token)).send(loadBody({ weightTonnes: 20 })).expect(201)).body;
    expect(any.estimatedFreight).toBe(estimateFreight('WHEEL_12', any.distanceKm));
  });
});

describe('load marketplace: post → find → offer → supplier receives → book → deliver', () => {
  it('runs the whole flow against Postgres', async () => {
    const sup = await supplier('Sharma Traders');
    const d1 = await driver('Rajesh Kumar', 'Pune', { truckType: 'TRUCK_19FT', capacityTonnes: 9 });
    const d2 = await driver('Imran Shaikh', 'Pune', { truckType: 'TRUCK_32FT', capacityTonnes: 16 });
    const unverified = await driver('Not Verified', 'Pune', { truckType: 'TRUCK_19FT', capacityTonnes: 9 }, false);

    // ---- Supplier posts goods (validation + duplicate prevention)
    const body = loadBody();
    const load = (await http().post(`${P}/loads`).set(bearer(sup.token)).send(body).expect(201)).body;
    expect(load).toMatchObject({ status: 'OPEN', pickupDate: tomorrow, weightTonnes: 7.5, minCapacityTonnes: 7.5, offer: 1800000, dimensions: { lengthFt: 18, widthFt: 7, heightFt: 7 } });
    expect(load.code).toMatch(/^GK-L\d{6}$/);
    expect(load.distanceKm).toBeGreaterThan(100);
    const dup = await http().post(`${P}/loads`).set(bearer(sup.token)).send(body).expect(409);
    expect(dup.body.code).toBe('DUPLICATE_LOAD');
    await http().post(`${P}/loads`).set(bearer(sup.token)).send(loadBody({ pickupDate: addDaysISO(todayIST(), -1) })).expect(400);
    await http().post(`${P}/loads`).set(bearer(sup.token)).send(loadBody({ weightTonnes: 0 })).expect(400);
    await http().post(`${P}/loads`).set(bearer(sup.token)).send(loadBody({ lengthFt: 10, widthFt: '' , heightFt: ''})).expect(400);
    await http().post(`${P}/loads`).set(bearer(sup.token)).send(loadBody({ pickupCity: 'Atlantis' })).expect(400);
    await http().post(`${P}/loads`).set(bearer(d1.token)).send(loadBody()).expect(403);

    // ---- Goods photo, served through a signed URL (no auth header needed, tampering rejected)
    const withPhoto = (await http().post(`${P}/loads/${load.id}/photos`).set(bearer(sup.token)).attach('file', PNG, { filename: 'cartons.png', contentType: 'image/png' }).expect(201)).body;
    expect(withPhoto.photos).toHaveLength(1);
    const url = withPhoto.photos[0].url as string;
    const img = await http().get(`${P}${url}`).expect(200);
    expect(Buffer.compare(img.body as Buffer, PNG)).toBe(0);
    await http().get(`${P}${url.replace(/s=[0-9a-f]{4}/, 's=0000')}`).expect(404);
    await http().post(`${P}/loads/${load.id}/photos`).set(bearer(sup.token)).attach('file', Buffer.from('%PDF-1.4'), { filename: 'x.pdf', contentType: 'application/pdf' }).expect(400);

    // ---- Drivers find it: filters, radius, pagination
    await http().put(`${P}/me/availability`).set(bearer(d1.token)).send({ currentCity: 'Pune', currentState: 'Maharashtra', ratePerKm: 38 }).expect(200);
    await http().post(`${P}/me/routes`).set(bearer(d1.token)).send({ fromCity: 'Pune', fromState: 'Maharashtra', toCity: 'Mumbai', toState: 'Maharashtra' }).expect(201);
    const market = (await http().get(`${P}/loads`).set(bearer(d1.token)).query({ pickupCity: 'pune', radiusKm: 50, sort: 'nearest', fitsMyTrucks: 'true', pageSize: 50 }).expect(200)).body;
    const mine = market.items.find((l: { id: string }) => l.id === load.id);
    expect(mine).toMatchObject({ saved: false, myQuote: null, onPreferredRoute: true, supplier: { businessName: 'Sharma Traders (e2e)' } });
    expect(mine.distanceFromYouKm).toBeGreaterThan(-1);
    expect(market.total).toBeGreaterThan(0);
    const delhi = (await http().get(`${P}/loads`).set(bearer(d1.token)).query({ dropCity: 'Delhi', search: load.code }).expect(200)).body;
    expect(delhi.total).toBe(0);
    const tooHeavy = (await http().get(`${P}/loads`).set(bearer(d1.token)).query({ maxWeight: 5, search: load.code }).expect(200)).body;
    expect(tooHeavy.total).toBe(0);
    const byCode = (await http().get(`${P}/loads`).set(bearer(d1.token)).query({ search: load.code, page: 1, pageSize: 1 }).expect(200)).body;
    expect(byCode).toMatchObject({ total: 1, page: 1, pageSize: 1 });
    await http().get(`${P}/loads`).set(bearer(sup.token)).expect(403);

    // ---- Save, contact, unverified driver blocked
    await http().put(`${P}/loads/${load.id}/save`).set(bearer(d1.token)).expect(200);
    const saved = (await http().get(`${P}/loads/saved`).set(bearer(d1.token)).expect(200)).body;
    expect(saved.some((l: { id: string; saved: boolean }) => l.id === load.id && l.saved)).toBe(true);
    const contact = (await http().get(`${P}/loads/${load.id}/contact`).set(bearer(d1.token)).expect(200)).body;
    expect(contact.businessName).toBe('Sharma Traders (e2e)');
    await http().post(`${P}/loads/${load.id}/quote`).set(bearer(unverified.token)).send({ amountRupees: 15000 }).expect(403);
    await http().get(`${P}/loads/${load.id}/contact`).set(bearer(unverified.token)).expect(403);

    // ---- Driver 1 submits a quotation, driver 2 accepts the supplier's price
    const q1 = (await http().post(`${P}/loads/${load.id}/quote`).set(bearer(d1.token)).send({ amountRupees: 16500, message: 'Can load today evening' }).expect(200)).body;
    expect(q1.myQuote).toMatchObject({ kind: 'COUNTER', amount: 1650000, status: 'PENDING' });
    // revise (still one quote per driver)
    await http().post(`${P}/loads/${load.id}/quote`).set(bearer(d1.token)).send({ amountRupees: 16000 }).expect(200);
    const q2 = (await http().post(`${P}/loads/${load.id}/accept`).set(bearer(d2.token)).send({}).expect(200)).body;
    expect(q2.myQuote).toMatchObject({ kind: 'ACCEPT_OFFER', amount: 1800000 });

    // ---- Supplier receives the offers
    const detail = (await http().get(`${P}/loads/mine/${load.id}`).set(bearer(sup.token)).expect(200)).body;
    expect(detail.quotes).toHaveLength(2);
    expect(detail.quotes[0]).toMatchObject({ amount: 1600000, status: 'PENDING', driver: { name: 'Rajesh Kumar', verified: true } });
    const supHome = (await http().get(`${P}/me/supplier/home`).set(bearer(sup.token)).expect(200)).body;
    expect(supHome.newOffers).toBe(2);
    expect(supHome.openLoads).toBe(1);
    const supNotes = (await http().get(`${P}/notifications`).set(bearer(sup.token)).expect(200)).body;
    expect(JSON.stringify(supNotes)).toMatch(/New offer: ₹16,000/);
    const history = (await http().get(`${P}/loads/mine`).set(bearer(sup.token)).query({ status: 'OPEN' }).expect(200)).body;
    expect(history.items[0]).toMatchObject({ id: load.id, quoteCount: 2 });
    // another supplier can't see it
    const other = await supplier('Other Co');
    await http().get(`${P}/loads/mine/${load.id}`).set(bearer(other.token)).expect(404);

    // ---- Supplier accepts driver 1: booked; driver 2 declined
    const q1Id = detail.quotes.find((q: { driver: { name: string } }) => q.driver.name === 'Rajesh Kumar').id;
    const booked = (await http().post(`${P}/loads/${load.id}/quotes/${q1Id}/accept`).set(bearer(sup.token)).expect(200)).body;
    expect(booked.status).toBe('BOOKED');
    expect(booked.booking).toMatchObject({ status: 'ACCEPTED', fare: 1600000, driverName: 'Rajesh Kumar' });
    expect(booked.quotes.map((q: { status: string }) => q.status).sort()).toEqual(['ACCEPTED', 'DECLINED']);
    await http().post(`${P}/loads/${load.id}/quotes/${q1Id}/accept`).set(bearer(sup.token)).expect(409);
    await http().post(`${P}/loads/${load.id}/quote`).set(bearer(d2.token)).send({ amountRupees: 15000 }).expect(409);
    const d2Notes = (await http().get(`${P}/notifications`).set(bearer(d2.token)).expect(200)).body;
    expect(JSON.stringify(d2Notes)).toMatch(/booked by another truck/);

    // ---- Driver runs the trip; earnings update
    const trips = (await http().get(`${P}/me/bookings`).set(bearer(d1.token)).query({ scope: 'active' }).expect(200)).body;
    expect(trips.items[0]).toMatchObject({ loadId: load.id, status: 'ACCEPTED' });
    expect(trips.items[0].supplierPhone).toBeTruthy();
    const bId = trips.items[0].id;
    await http().patch(`${P}/bookings/${bId}/status`).set(bearer(d1.token)).send({ status: 'DELIVERED' }).expect(409);
    await http().patch(`${P}/bookings/${bId}/status`).set(bearer(sup.token)).send({ status: 'IN_TRANSIT' }).expect(409);
    const before = (await http().get(`${P}/bookings/${bId}/track`).set(bearer(sup.token)).expect(200)).body;
    expect(before.phase).toBe('TO_PICKUP');
    await http().patch(`${P}/bookings/${bId}/status`).set(bearer(d1.token)).send({ status: 'IN_TRANSIT' }).expect(409);
    await http().patch(`${P}/bookings/${bId}/status`).set(bearer(d1.token)).send({ status: 'IN_TRANSIT', confirmAway: true }).expect(200);
    // ---- Driver's phone shares GPS; supplier tracks the truck
    const shared = (await http().put(`${P}/me/availability`).set(bearer(d1.token)).send({ lat: 18.55, lng: 73.85 }).expect(200)).body;
    expect(shared.currentCity).toBe('Pune');
    const tr = (await http().get(`${P}/bookings/${bId}/track`).set(bearer(sup.token)).expect(200)).body;
    expect(tr).toMatchObject({ phase: 'TO_DROP', status: 'IN_TRANSIT', truck: { nearCity: 'Pune' }, driver: { name: 'Rajesh Kumar' } });
    expect(tr.etaMinutes).toBe(Math.round((tr.distanceLeftKm / 40) * 60));
    expect(tr.driver.phone).toBeTruthy();
    await http().get(`${P}/bookings/${bId}/track`).set(bearer(other.token)).expect(404);
    await http().get(`${P}/bookings/${bId}/track`).set(bearer(d1.token)).expect(200);
    await http().patch(`${P}/bookings/${bId}/status`).set(bearer(d1.token)).send({ status: 'DELIVERED' }).expect(409);
    await http().patch(`${P}/bookings/${bId}/status`).set(bearer(d1.token)).send({ status: 'DELIVERED', confirmAway: true }).expect(200);
    const earn = (await http().get(`${P}/me/driver/earnings`).set(bearer(d1.token)).expect(200)).body;
    expect(earn).toMatchObject({ today: 1600000, thisMonth: 1600000, tripsThisMonth: 1 });
    const home = (await http().get(`${P}/me/driver/home`).set(bearer(d1.token)).expect(200)).body;
    expect(home).toMatchObject({ completedTrips: 1, kycVerified: true, availability: { currentCity: 'Pune', ratePerKm: 3800 } });
    expect(home.preferredRoutes).toHaveLength(1);
    const supHistory = (await http().get(`${P}/me/bookings`).set(bearer(sup.token)).query({ scope: 'past' }).expect(200)).body;
    expect(supHistory.items[0]).toMatchObject({ status: 'DELIVERED', loadId: load.id });
    expect(supHistory.items[0].vehicleNumber).toBeTruthy();
  });
});

describe('truck search + direct request', () => {
  it('finds verified trucks with filters and books on driver acceptance', async () => {
    const sup = await supplier('Patel Exports');
    const d = await driver('Suresh Patil', 'Nashik', { truckType: 'TRUCK_32FT', capacityTonnes: 16 });
    await http().patch(`${P}/me/driver/status`).set(bearer(d.token)).send({ isOnline: true }).expect(200);
    await http().put(`${P}/me/availability`).set(bearer(d.token)).send({ currentCity: 'Nashik', currentState: 'Maharashtra' }).expect(200);
    await http().put(`${P}/me/vehicles/${d.vehicleId}/photo`).set(bearer(d.token)).attach('file', PNG, { filename: 'truck.png', contentType: 'image/png' }).expect(200);

    const res = (await http().get(`${P}/trucks/search`).set(bearer(sup.token)).query({ city: 'Nashik', state: 'Maharashtra', dropCity: 'Ahmedabad', dropState: 'Gujarat', truckType: 'TRUCK_32FT', minCapacity: 12, availability: 'available', radiusKm: 50, pageSize: 50 }).expect(200)).body;
    const hit = res.items.find((t: { vehicleId: string }) => t.vehicleId === d.vehicleId);
    expect(hit).toMatchObject({ availability: 'AVAILABLE', truckType: 'TRUCK_32FT', capacityTonnes: 16, driver: { name: 'Suresh Patil' }, currentCity: 'Nashik' });
    expect(hit.photoUrl).toMatch(/^\/media\//);
    expect(hit.estimatedFreight).toBeGreaterThan(0);
    expect(res.tripKm).toBeGreaterThan(100);
    // price filter excludes it, small-truck filter excludes it
    const cheap = (await http().get(`${P}/trucks/search`).set(bearer(sup.token)).query({ city: 'Nashik', state: 'Maharashtra', maxRatePerKm: 10, search: hit.registrationNumber }).expect(200)).body;
    expect(cheap.total).toBe(0);
    const mini = (await http().get(`${P}/trucks/search`).set(bearer(sup.token)).query({ city: 'Nashik', state: 'Maharashtra', truckType: 'MINI_TRUCK', search: hit.registrationNumber }).expect(200)).body;
    expect(mini.total).toBe(0);
    await http().get(`${P}/trucks/search`).set(bearer(d.token)).query({ city: 'Nashik', state: 'Maharashtra' }).expect(403);
    await http().get(`${P}/trucks/search`).set(bearer(sup.token)).query({ state: 'Maharashtra' }).expect(400);

    // Supplier requests this truck for a load; the driver accepts -> booked immediately
    const load = (await http().post(`${P}/loads`).set(bearer(sup.token)).send(loadBody({ pickupCity: 'Nashik', dropCity: 'Ahmedabad', dropState: 'Gujarat', weightTonnes: 14, truckType: 'TRUCK_32FT', offerRupees: 52000 })).expect(201)).body;
    await http().post(`${P}/loads/${load.id}/invites`).set(bearer(sup.token)).send({ vehicleId: d.vehicleId }).expect(200);
    await http().post(`${P}/loads/${load.id}/invites`).set(bearer(sup.token)).send({ vehicleId: d.vehicleId }).expect(409);
    const reqs = (await http().get(`${P}/loads/requests`).set(bearer(d.token)).expect(200)).body;
    expect(reqs.some((r: { loadId: string }) => r.loadId === load.id)).toBe(true);
    const accepted = (await http().post(`${P}/loads/${load.id}/accept`).set(bearer(d.token)).send({}).expect(200)).body;
    expect(accepted.status).toBe('BOOKED');
    const detail = (await http().get(`${P}/loads/mine/${load.id}`).set(bearer(sup.token)).expect(200)).body;
    expect(detail.booking).toMatchObject({ fare: 5200000, status: 'ACCEPTED' });
    expect(detail.invites[0].status).toBe('ACCEPTED');
  });

  it('lets a driver reject a load so it leaves their marketplace', async () => {
    const sup = await supplier('Reject Test');
    const d = await driver('Ravi Rao', 'Pune', { truckType: 'TRUCK_19FT', capacityTonnes: 9 });
    const load = (await http().post(`${P}/loads`).set(bearer(sup.token)).send(loadBody({ weightTonnes: 3 })).expect(201)).body;
    const before = (await http().get(`${P}/loads`).set(bearer(d.token)).query({ search: load.code }).expect(200)).body;
    expect(before.total).toBe(1);
    await http().post(`${P}/loads/${load.id}/reject`).set(bearer(d.token)).expect(204);
    const afterRej = (await http().get(`${P}/loads`).set(bearer(d.token)).query({ search: load.code }).expect(200)).body;
    expect(afterRej.total).toBe(0);
    // Supplier cancels; quotes impossible after
    await http().post(`${P}/loads/${load.id}/cancel`).set(bearer(sup.token)).expect(200);
    await http().post(`${P}/loads/${load.id}/accept`).set(bearer(d.token)).send({}).expect(409);
  });
});
