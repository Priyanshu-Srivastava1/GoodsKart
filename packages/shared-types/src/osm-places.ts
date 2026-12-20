import { nearestCity } from './cities';
import type { PlaceResult, PlaceSuggestion } from './models';

/**
 * Free address search on OpenStreetMap through Photon (photon.komoot.io): villages, areas, streets and PIN codes
 * across India, no key. Used when Google is not set up. Runs in the browser (Photon allows it) and on the server.
 * Photon has no "details" call, so a suggestion's id carries its own point and address ("osm:" + base64url JSON).
 */
export const PHOTON_URL = 'https://photon.komoot.io';
const INDIA_BBOX = '68.0,6.5,97.5,37.2';

type Props = {
  name?: string; housenumber?: string; street?: string; locality?: string; district?: string;
  city?: string; county?: string; state?: string; postcode?: string; countrycode?: string; type?: string;
};
type Feature = { geometry?: { coordinates?: [number, number] }; properties?: Props };

const uniq = (xs: (string | undefined)[]) => {
  const seen = new Set<string>();
  return xs.filter((x): x is string => !!x && !seen.has(x.toLowerCase()) && !!seen.add(x.toLowerCase()));
};

/** "Bairia" + "Muzaffarpur, Bihar 842001" */
function labels(p: Props): { main: string; secondary: string } {
  const street = p.street ? [p.housenumber, p.street].filter(Boolean).join(' ') : undefined;
  const main = p.name ?? street ?? p.locality ?? p.district ?? p.city ?? p.county ?? '';
  const rest = uniq([p.name ? street : undefined, p.locality, p.district, p.city, p.county, p.state]).filter((x) => x.toLowerCase() !== main.toLowerCase());
  return { main, secondary: [rest.join(', '), p.postcode].filter(Boolean).join(' ') };
}

function toPlace(f: Feature): PlaceResult {
  const [lng, lat] = f.geometry!.coordinates!;
  const p = f.properties ?? {};
  const { main, secondary } = labels(p);
  const named = ['city', 'town', 'village', 'hamlet', 'locality', 'district', 'county'].includes(p.type ?? '') ? p.name : undefined;
  const near = !(p.city ?? named ?? p.county) || !p.state ? nearestCity({ lat, lng }).city : null;
  return {
    lat,
    lng,
    address: [main, secondary].filter(Boolean).join(', ').slice(0, 160),
    city: (p.city ?? named ?? p.county ?? near!.name).slice(0, 60),
    state: (p.state ?? near!.state).slice(0, 60),
    pincode: p.postcode && /^\d{6}$/.test(p.postcode) ? p.postcode : null,
    source: 'osm',
    approximate: false,
  };
}

function b64urlEncode(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(s: string): string {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export function encodeOsmPlaceId(r: PlaceResult): string {
  return 'osm:' + b64urlEncode(JSON.stringify([+r.lat.toFixed(6), +r.lng.toFixed(6), r.address, r.city, r.state, r.pincode]));
}

/** "osm:..." id → place, or null when the id is not a valid place in India. No network call. */
export function decodeOsmPlaceId(id: string): PlaceResult | null {
  if (!id.startsWith('osm:') || id.length > 900) return null;
  try {
    const [lat, lng, address, city, state, pincode] = JSON.parse(b64urlDecode(id.slice(4))) as unknown[];
    const ok =
      typeof lat === 'number' && typeof lng === 'number' && lat > 6 && lat < 38 && lng > 67 && lng < 98 &&
      typeof address === 'string' && typeof city === 'string' && typeof state === 'string' &&
      (pincode === null || (typeof pincode === 'string' && /^\d{6}$/.test(pincode)));
    if (!ok) return null;
    return { lat, lng, address: address.slice(0, 160), city: city.slice(0, 60), state: state.slice(0, 60), pincode, source: 'osm', approximate: false };
  } catch {
    return null;
  }
}

export interface OsmFetchOptions {
  baseUrl?: string;
  /** Server only: an honest User-Agent (browsers send their own). */
  headers?: Record<string, string>;
  timeoutMs?: number;
}

async function photon(path: string, params: Record<string, string>, o: OsmFetchOptions): Promise<Feature[]> {
  const url = `${o.baseUrl ?? PHOTON_URL}${path}?${new URLSearchParams(params)}`;
  const res = await fetch(url, { headers: { Accept: 'application/json', ...o.headers }, signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(o.timeoutMs ?? 6000) : undefined });
  if (!res.ok) throw new Error(`Photon HTTP ${res.status}`);
  const b = (await res.json()) as { features?: Feature[] };
  return (b.features ?? []).filter((f) => f.properties?.countrycode?.toUpperCase() === 'IN' && f.geometry?.coordinates);
}

/** Up to 8 suggestions in India for what the user typed. */
export async function osmAutocomplete(input: string, near?: { lat: number; lng: number }, o: OsmFetchOptions = {}): Promise<PlaceSuggestion[]> {
  const params: Record<string, string> = { q: input.trim(), limit: '10', lang: 'en', bbox: INDIA_BBOX };
  if (near) Object.assign(params, { lat: String(near.lat), lon: String(near.lng) });
  const seen = new Set<string>();
  return (await photon('/api', params, o))
    .flatMap((f): PlaceSuggestion[] => {
      const { main, secondary } = labels(f.properties ?? {});
      const k = `${main}|${secondary}`.toLowerCase();
      if (!main || seen.has(k)) return [];
      seen.add(k);
      return [{ id: encodeOsmPlaceId(toPlace(f)), main, secondary, source: 'osm' }];
    })
    .slice(0, 8);
}

/** Address for a point in India, or null. */
export async function osmReverse(lat: number, lng: number, o: OsmFetchOptions = {}): Promise<PlaceResult | null> {
  const f = (await photon('/reverse', { lat: String(lat), lon: String(lng), lang: 'en', limit: '1' }, o))[0];
  return f ? { ...toPlace(f), lat, lng } : null;
}

/** Lower case words of 3+ letters: "Bairiya, Muzaffarpur" → ["bairiya", "muzaffarpur"]. */
const words = (s: string) =>
  s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3);

/** Typed word ≈ place word: the start of it, or the same first four letters ("bairiya" ≈ "bairia"). */
const like = (typed: string, word: string) =>
  word.startsWith(typed) || (typed.length >= 4 && word.length >= 4 && typed.slice(0, 4) === word.slice(0, 4));

/**
 * How well a suggestion answers what was typed. The first typed word is what people mean ("Bairiya" in
 * "bairiya, muzaffarpur"); the later words usually name the town or district it is in.
 */
export function suggestionScore(typed: string, s: PlaceSuggestion): number {
  const q = words(typed);
  if (!q.length) return 0;
  const main = words(s.main);
  const all = [...main, ...words(s.secondary)];
  const firstInMain = main.some((w) => like(q[0]!, w)) ? 100 : 0;
  return firstInMain + q.filter((t) => all.some((w) => like(t, w))).length * 10;
}

/** True when the top suggestion has the first typed word in its name, so the list answers the search. */
export function answersQuery(typed: string, list: PlaceSuggestion[]): boolean {
  return !!list[0] && suggestionScore(typed, list[0]) >= 100;
}

/**
 * Two lists for one search (our own place list and OpenStreetMap) as one: best match first, then the order each
 * list gave, earlier lists first on a tie; same name and area only once. Up to `max`.
 */
export function mergeSuggestions(typed: string, lists: PlaceSuggestion[][], max = 8): PlaceSuggestion[] {
  const seen = new Set<string>();
  const all: { s: PlaceSuggestion; score: number; order: number }[] = [];
  lists.forEach((list, li) =>
    list.forEach((s, i) => {
      const k = `${s.main}|${s.secondary.replace(/\s*\d{6}$/, '')}`.toLowerCase();
      if (seen.has(k)) return;
      seen.add(k);
      all.push({ s, score: suggestionScore(typed, s), order: li * 100 + i });
    }),
  );
  return all.sort((a, b) => b.score - a.score || a.order - b.order).slice(0, max).map((x) => x.s);
}
