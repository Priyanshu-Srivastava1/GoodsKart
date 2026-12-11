import { BadRequestException } from '@nestjs/common';
import { nearestCity, type PlaceResult, type PlaceSuggestion } from '@goodskart/shared-types';
import { config } from '../../config/config';

/**
 * Free address search when Google is not set up: Photon (photon.komoot.io), built on OpenStreetMap.
 * It knows villages, areas, streets and PIN codes across India. Fair-use service, so results are cached,
 * requests carry an honest User-Agent, and the per-user limit in the controller applies.
 * Photon has no "details" call, so a suggestion's id carries its own point and address.
 */
const INDIA_BBOX = '68.0,6.5,97.5,37.2';
const TIMEOUT_MS = 6000;
const TTL_MS = 24 * 60 * 60_000;
const MAX_ENTRIES = 3000;
const UA = 'GoodsKart/0.1 (logistics app; https://goodskart-mobile.vercel.app)';

type Props = {
  name?: string; housenumber?: string; street?: string; locality?: string; district?: string;
  city?: string; county?: string; state?: string; postcode?: string; countrycode?: string; type?: string;
};
type Feature = { geometry?: { coordinates?: [number, number] }; properties?: Props };

const cache = new Map<string, { at: number; v: unknown }>();
function cached<T>(key: string): T | undefined {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.v as T;
  return undefined;
}
function store(key: string, v: unknown) {
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), v });
}

async function photon(path: string, params: Record<string, string>): Promise<Feature[]> {
  const url = `${config.maps.photonUrl}${path}?${new URLSearchParams(params)}`;
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Photon HTTP ${res.status}`);
  const b = (await res.json()) as { features?: Feature[] };
  return (b.features ?? []).filter((f) => f.properties?.countrycode?.toUpperCase() === 'IN' && f.geometry?.coordinates);
}

const uniq = (xs: (string | undefined)[]) => {
  const seen = new Set<string>();
  return xs.filter((x): x is string => !!x && !seen.has(x.toLowerCase()) && !!seen.add(x.toLowerCase()));
};

/** "Bairiya" + "Muzaffarpur, Bihar 842001" */
function labels(p: Props): { main: string; secondary: string } {
  const street = p.street ? [p.housenumber, p.street].filter(Boolean).join(' ') : undefined;
  const main = p.name ?? street ?? p.locality ?? p.district ?? p.city ?? p.county ?? '';
  const rest = uniq([p.name ? street : undefined, p.locality, p.district, p.city, p.county, p.state]).filter((x) => x.toLowerCase() !== main.toLowerCase());
  const secondary = [rest.join(', '), p.postcode].filter(Boolean).join(' ');
  return { main, secondary };
}

function toPlace(f: Feature): PlaceResult {
  const [lng, lat] = f.geometry!.coordinates!;
  const p = f.properties ?? {};
  const { main, secondary } = labels(p);
  const village = ['city', 'town', 'village', 'hamlet', 'locality', 'district', 'county'].includes(p.type ?? '') ? p.name : undefined;
  const near = !(p.city ?? p.county ?? village) || !p.state ? nearestCity({ lat, lng }).city : null;
  return {
    lat,
    lng,
    address: [main, secondary].filter(Boolean).join(', ').slice(0, 160),
    city: (p.city ?? village ?? p.county ?? near!.name).slice(0, 60),
    state: (p.state ?? near!.state).slice(0, 60),
    pincode: p.postcode && /^\d{6}$/.test(p.postcode) ? p.postcode : null,
    source: 'osm',
    approximate: false,
  };
}

const enc = (r: PlaceResult) =>
  'osm:' + Buffer.from(JSON.stringify([+r.lat.toFixed(6), +r.lng.toFixed(6), r.address, r.city, r.state, r.pincode])).toString('base64url');

/** Suggestion id → place (no network call). */
export function photonDetails(id: string): PlaceResult {
  try {
    const [lat, lng, address, city, state, pincode] = JSON.parse(Buffer.from(id.slice(4), 'base64url').toString('utf8')) as unknown[];
    const ok =
      typeof lat === 'number' && typeof lng === 'number' && lat > 6 && lat < 38 && lng > 67 && lng < 98 &&
      typeof address === 'string' && typeof city === 'string' && typeof state === 'string' &&
      (pincode === null || (typeof pincode === 'string' && /^\d{6}$/.test(pincode)));
    if (!ok) throw new Error('bad');
    return { lat, lng, address: address.slice(0, 160), city: city.slice(0, 60), state: state.slice(0, 60), pincode, source: 'osm', approximate: false };
  } catch {
    throw new BadRequestException({ message: 'Bad place id', code: 'BAD_PLACE' });
  }
}

export async function photonAutocomplete(input: string, near?: { lat: number; lng: number }): Promise<PlaceSuggestion[]> {
  const q = input.trim().toLowerCase();
  const key = `a:${q}:${near ? `${near.lat.toFixed(1)},${near.lng.toFixed(1)}` : ''}`;
  const hit = cached<PlaceSuggestion[]>(key);
  if (hit) return hit;
  const params: Record<string, string> = { q, limit: '10', lang: 'en', bbox: INDIA_BBOX };
  if (near) Object.assign(params, { lat: String(near.lat), lon: String(near.lng) });
  const seen = new Set<string>();
  const out = (await photon('/api', params)).flatMap((f): PlaceSuggestion[] => {
    const place = toPlace(f);
    const { main, secondary } = labels(f.properties ?? {});
    const k = `${main}|${secondary}`.toLowerCase();
    if (!main || seen.has(k)) return [];
    seen.add(k);
    return [{ id: enc(place), main, secondary, source: 'osm' as const }];
  }).slice(0, 8);
  store(key, out);
  return out;
}

export async function photonReverse(lat: number, lng: number): Promise<PlaceResult | null> {
  const key = `r:${lat.toFixed(4)},${lng.toFixed(4)}`;
  const hit = cached<PlaceResult | null>(key);
  if (hit !== undefined) return hit;
  const f = (await photon('/reverse', { lat: String(lat), lon: String(lng), lang: 'en', limit: '1' }))[0];
  const r = f ? { ...toPlace(f), lat, lng } : null;
  store(key, r);
  return r;
}
