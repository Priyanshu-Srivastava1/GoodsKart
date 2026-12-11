#!/usr/bin/env node
/**
 * DEVELOPMENT ONLY: drive a truck along a booking's route so you can watch live tracking without leaving your desk.
 *
 *   npm run gps:simulate -w @goodskart/api -- --phone 9876543210 [--booking <id>] [--step 300] [--every 2] [--api http://localhost:4000/api/v1]
 *
 * It signs in as the DRIVER with the dev OTP code (only returned when OTP_DEV_LOG=true and NODE_ENV is not
 * production, so this cannot work against a live server), picks the driver's started trip (or --booking), and posts
 * GPS fixes along the stored road route (or a straight line pickup → drop) through the normal
 * POST /bookings/:id/location endpoint, with the same checks real phones get. Every fix is marked in the log.
 * Start the trip first (driver: Start Trip). Stop with Ctrl+C.
 */
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]?.startsWith('--') || all[i + 1] == null ? 'true' : all[i + 1]]] : acc), []),
);
const API = (args.api || process.env.SIM_API_URL || 'http://localhost:4000/api/v1').replace(/\/$/, '');
const phone = args.phone;
const stepM = Number(args.step || 300);
const everyS = Number(args.every || 2);
if (process.env.NODE_ENV === 'production') fail('Refusing to run with NODE_ENV=production.');
if (!phone) fail('Give the driver phone: --phone 9876543210');
if (!(stepM > 0 && stepM < 2000)) fail('--step must be between 1 and 1999 metres (bigger jumps are rejected by the server as impossible).');

function fail(msg) {
  console.error(`simulate-gps: ${msg}`);
  process.exit(1);
}
async function call(method, path, body, token) {
  const r = await fetch(`${API}${path}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  const json = text ? JSON.parse(text) : null;
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${json?.message ?? text}`);
  return json;
}
function decode(str) {
  const out = [];
  let i = 0, lat = 0, lng = 0;
  while (i < str.length) {
    for (const k of [0, 1]) {
      let b, shift = 0, res = 0;
      do { b = str.charCodeAt(i++) - 63; res |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      const d = res & 1 ? ~(res >> 1) : res >> 1;
      if (k === 0) lat += d; else lng += d;
    }
    out.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return out;
}
const rad = Math.PI / 180;
const dist = (a, b) => 2 * 6371000 * Math.asin(Math.sqrt(Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2));
const brg = (a, b) => (Math.atan2(Math.sin((b.lng - a.lng) * rad) * Math.cos(b.lat * rad), Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lng - a.lng) * rad)) / rad + 360) % 360;
/** Points every `step` metres along the path. */
function resample(path, step) {
  const out = [path[0]];
  let carry = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], d = dist(a, b);
    let pos = step - carry;
    while (pos <= d) {
      const f = pos / d;
      out.push({ lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f });
      pos += step;
    }
    carry = (carry + d) % step;
  }
  out.push(path[path.length - 1]);
  return out;
}

const otp = await call('POST', '/auth/otp/request', { phone });
if (!otp.devCode) fail('The API did not return a dev OTP code. Set OTP_DEV_LOG=true in apps/api/.env (development only) and restart dev:api.');
const session = await call('POST', '/auth/otp/verify', { phone, code: otp.devCode });
const token = session.accessToken ?? session.tokens?.accessToken;
if (!token) fail('Sign-in did not return an access token.');
let bookingId = args.booking;
if (!bookingId) {
  const home = await call('GET', '/me/driver/home', null, token);
  const live = home.activeTrips.find((b) => b.tripStage === 'TO_PICKUP' || b.tripStage === 'LOADED' || b.tripStage === 'TO_DROP');
  if (!live) fail('This driver has no started trip. Open the trip as the driver and press Start Trip first.');
  bookingId = live.id;
}
const track = await call('GET', `/bookings/${bookingId}/track`, null, token);
const target = track.phase === 'TO_PICKUP' ? 'pickup' : 'drop';
const start = track.truck ?? (target === 'pickup' ? { lat: track.pickup.lat + 0.05, lng: track.pickup.lng + 0.05 } : track.pickup);
const path = target === 'drop' && track.route.polyline ? decode(track.route.polyline) : [start, track[target]];
const pts = resample(path, stepM);
console.log(`simulate-gps (DEV ONLY): booking ${bookingId}, ${track.phase}, ${pts.length} fixes every ${everyS}s towards ${track[target].city}. Ctrl+C to stop.`);
for (let i = 0; i < pts.length; i++) {
  const p = pts[i], next = pts[Math.min(i + 1, pts.length - 1)];
  try {
    const r = await call('POST', `/bookings/${bookingId}/location`, { lat: p.lat, lng: p.lng, accuracyM: 12, heading: i < pts.length - 1 ? Math.round(brg(p, next)) : null, speedKmph: 45, at: new Date().toISOString() }, token);
    console.log(`[sim ${i + 1}/${pts.length}] ${p.lat.toFixed(5)},${p.lng.toFixed(5)}${r?.stale ? ' (ignored by server)' : ''}`);
  } catch (e) {
    console.error(`[sim] ${e.message}`);
    if (String(e.message).includes('TRACKING_OFF')) break;
  }
  await new Promise((res) => setTimeout(res, everyS * 1000));
}
console.log('simulate-gps: reached the end of the route. Press the next trip step in the driver screen to continue.');
