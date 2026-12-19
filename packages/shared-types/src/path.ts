/**
 * Road-line geometry for live tracking (used by the API and the apps): snap a GPS fix onto the route, cut the
 * route at the truck, measure what is left, and encode the rest again. Plain maths, no map library.
 */

export interface LatLngPoint {
  lat: number;
  lng: number;
}

/** Where a point lands on a path. */
export interface PathSnap {
  /** Closest point on the path. */
  point: LatLngPoint;
  /** Index of the segment it is on (path[index] → path[index + 1]). */
  index: number;
  /** Metres from the given point to the path (how far off the road the fix is). */
  offM: number;
  /** Metres along the path from its start to `point`. */
  alongM: number;
  /** Metres along the path from `point` to its end. */
  leftM: number;
}

const R = 6371000;
const RAD = Math.PI / 180;

/** Metres between two points (haversine). */
export function metresApart(a: LatLngPoint, b: LatLngPoint): number {
  const dLat = (b.lat - a.lat) * RAD;
  const dLng = (b.lng - a.lng) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Total length of a path in metres. */
export function pathLengthM(path: LatLngPoint[]): number {
  let m = 0;
  for (let i = 1; i < path.length; i++) m += metresApart(path[i - 1]!, path[i]!);
  return m;
}

/**
 * Closest point on the path to `p`. Each segment is treated as flat around `p` (fine for the few-km pieces a road
 * line is made of). Null for a path with fewer than two points.
 */
export function snapToPath(path: LatLngPoint[], p: LatLngPoint): PathSnap | null {
  if (path.length < 2) return null;
  const kx = Math.cos(p.lat * RAD) * R * RAD; // metres per degree of longitude here
  const ky = R * RAD; // metres per degree of latitude
  let best: { i: number; t: number; d2: number } | null = null;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i]!;
    const b = path[i + 1]!;
    const ax = (a.lng - p.lng) * kx;
    const ay = (a.lat - p.lat) * ky;
    const dx = (b.lng - a.lng) * kx;
    const dy = (b.lat - a.lat) * ky;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len2)) : 0;
    const x = ax + dx * t;
    const y = ay + dy * t;
    const d2 = x * x + y * y;
    if (!best || d2 < best.d2) best = { i, t, d2 };
  }
  const a = path[best!.i]!;
  const b = path[best!.i + 1]!;
  const point = { lat: a.lat + (b.lat - a.lat) * best!.t, lng: a.lng + (b.lng - a.lng) * best!.t };
  let alongM = 0;
  for (let i = 0; i < best!.i; i++) alongM += metresApart(path[i]!, path[i + 1]!);
  alongM += metresApart(a, point);
  const total = pathLengthM(path);
  return { point, index: best!.i, offM: Math.sqrt(best!.d2), alongM, leftM: Math.max(0, total - alongM) };
}

/** The path cut at a snap: [start … snap point] and [snap point … end]. */
export function splitPathAt(path: LatLngPoint[], s: PathSnap): { done: LatLngPoint[]; left: LatLngPoint[] } {
  return { done: [...path.slice(0, s.index + 1), s.point], left: [s.point, ...path.slice(s.index + 1)] };
}

/** Encodes points as a Google encoded polyline (precision 5), the inverse of `decodePolyline`. */
export function encodePolyline(points: LatLngPoint[]): string {
  let out = '';
  let pLat = 0;
  let pLng = 0;
  const enc = (v: number) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    let s = '';
    while (n >= 0x20) {
      s += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
      n >>= 5;
    }
    return s + String.fromCharCode(n + 63);
  };
  for (const p of points) {
    const lat = Math.round(p.lat * 1e5);
    const lng = Math.round(p.lng * 1e5);
    out += enc(lat - pLat) + enc(lng - pLng);
    pLat = lat;
    pLng = lng;
  }
  return out;
}

/** A fix further than this from the road line is not snapped (the truck took another road, or GPS is poor). */
export const SNAP_MAX_OFF_M = 250;
