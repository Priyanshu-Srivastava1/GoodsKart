/** Shared real-flow helpers for the Day 5B suites: OTP login, profiles, a booked load. */
import { addDaysISO, todayIST } from '@goodskart/validation';
import { fresh, PNG, type bootApp, type CapturingSms } from './helpers';

export const P = '/api/v1';
export const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

export function flow(http: Awaited<ReturnType<typeof bootApp>>['http'], sms: CapturingSms) {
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
  async function driver(name: string, base = 'Pune') {
    const s = await login(fresh.phone());
    await http().patch(`${P}/me`).set(bearer(s.accessToken)).send({ name }).expect(200);
    const t = (await http().post(`${P}/me/role`).set(bearer(s.accessToken)).send({ role: 'DRIVER' }).expect(201)).body.accessToken as string;
    await http().put(`${P}/me/driver-profile`).set(bearer(t)).send({ licenseNumber: fresh.licence(), baseCity: base, baseState: 'Maharashtra' }).expect(200);
    const v = (await http().post(`${P}/me/vehicles`).set(bearer(t)).send({ registrationNumber: fresh.reg(), truckType: 'TRUCK_19FT', capacityTonnes: 9 }).expect(201)).body;
    await http().post(`${P}/me/documents`).set(bearer(t)).field('type', 'VEHICLE_RC').field('vehicleId', v.id).attach('file', PNG, { filename: 'rc.png', contentType: 'image/png' }).expect(201);
    await http().post(`${P}/me/documents`).set(bearer(t)).field('type', 'DRIVING_LICENCE').attach('file', PNG, { filename: 'dl.png', contentType: 'image/png' }).expect(201);
    await http().patch(`${P}/admin/users/${s.user.id}/kyc`).set(bearer(await adminToken())).send({ status: 'VERIFIED' }).expect(200);
    return { token: t, userId: s.user.id as string, vehicleId: v.id as string, registrationNumber: v.registrationNumber as string };
  }
  /** Supplier posts Pune → Mumbai, the driver accepts the offer, the supplier confirms: a booking in ACCEPTED. */
  async function booking(sup: { token: string }, drv: { token: string }, offerRupees = 18000, inDays = 1, points: Record<string, number> = {}) {
    const load = (
      await http()
        .post(`${P}/loads`)
        .set(bearer(sup.token))
        .send({
          pickupAddress: `Plot ${Math.floor(Math.random() * 1e6)}, Chakan MIDC`,
          pickupCity: 'Pune',
          pickupState: 'Maharashtra',
          dropAddress: 'Gala 12, Andheri East',
          dropCity: 'Mumbai',
          dropState: 'Maharashtra',
          pickupDate: addDaysISO(todayIST(), inDays),
          goodsCategory: 'FMCG',
          weightTonnes: 7,
          offerRupees,
          ...points,
        })
        .expect(201)
    ).body;
    await http().post(`${P}/loads/${load.id}/accept`).set(bearer(drv.token)).send({}).expect(200);
    const detail = (await http().get(`${P}/loads/mine/${load.id}`).set(bearer(sup.token)).expect(200)).body;
    await http().post(`${P}/loads/${load.id}/quotes/${detail.quotes[0].id}/accept`).set(bearer(sup.token)).expect(200);
    const trips = (await http().get(`${P}/me/bookings`).set(bearer(drv.token)).query({ scope: 'active' }).expect(200)).body;
    const b = trips.items.find((x: { loadId: string }) => x.loadId === load.id);
    return { load, bookingId: b.id as string, booking: b };
  }
  return { login, adminToken, supplier, driver, booking };
}
