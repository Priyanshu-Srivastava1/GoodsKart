import { decodeOsmPlaceId, osmAutocomplete, osmReverse, type PlaceResult, type PlaceSuggestion } from '@goodskart/shared-types';
import { api } from './api';

/**
 * Address search for every screen. The server answers: Google or Ola Maps when set up, else GoodsKart's own list of
 * towns, villages, areas and PIN codes. Free OpenStreetMap search straight from this device is only asked when the
 * server knows nothing better than its city list.
 */
const OSM_TIMEOUT_MS = 2500;
const OSM_PAUSE_MS = 10 * 60_000;
let osmDownUntil = 0;
/** The free service is sometimes unreachable for hours: after one failure leave it alone, so typing stays fast. */
async function osm<T>(load: () => Promise<T>): Promise<T | null> {
  if (Date.now() < osmDownUntil) return null;
  try {
    return await load();
  } catch {
    osmDownUntil = Date.now() + OSM_PAUSE_MS;
    return null;
  }
}

/** Answers already fetched, so deleting a letter or typing it again is instant. */
const seen = new Map<string, PlaceSuggestion[]>();

type Lang = 'en' | 'hi';

export async function searchPlaces(body: { input: string; sessionToken?: string; near?: { lat: number; lng: number }; lang?: Lang }): Promise<PlaceSuggestion[]> {
  const key = [body.input.trim().toLowerCase(), body.near?.lat.toFixed(1), body.near?.lng.toFixed(1), body.lang].join('|');
  const hit = seen.get(key);
  if (hit) return hit;
  let r = await api.maps.autocomplete(body);
  if (!r.length || r[0]!.source === 'cities') {
    const more = await osm(() => osmAutocomplete(body.input, body.near, { timeoutMs: OSM_TIMEOUT_MS }));
    if (more?.length) r = more;
  }
  // Google and Ola bill by session, so only free answers are kept.
  if (r.length && r[0]!.source !== 'google' && r[0]!.source !== 'ola') {
    if (seen.size >= 200) seen.delete(seen.keys().next().value!);
    seen.set(key, r);
  }
  return r;
}

export async function placeDetails(id: string, q: { sessionToken?: string; lang?: Lang } = {}): Promise<PlaceResult> {
  return decodeOsmPlaceId(id) ?? api.maps.place(id, q);
}

export async function reversePlace(lat: number, lng: number, lang: Lang = 'en'): Promise<PlaceResult> {
  const r = await api.maps.reverse(lat, lng, lang);
  if (r.source === 'google' || r.source === 'ola') return r;
  return (await osm(() => osmReverse(lat, lng, { timeoutMs: OSM_TIMEOUT_MS }))) ?? r;
}
