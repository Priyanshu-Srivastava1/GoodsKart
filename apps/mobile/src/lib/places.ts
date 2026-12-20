import { answersQuery, decodeOsmPlaceId, mergeSuggestions, osmAutocomplete, osmReverse, type PlaceResult, type PlaceSuggestion } from '@goodskart/shared-types';
import { api } from './api';

/**
 * Address search for every screen. The server answers: Google or Ola Maps when set up, else GoodsKart's own list of
 * towns, villages, areas and PIN codes (plus OpenStreetMap when the server can reach it). Free OpenStreetMap search
 * straight from this device is added when the server's answer does not match what was typed.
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

/**
 * Suggestions for what was typed. Our server answers first (fast). When its best answer is not the place typed
 * (it knows towns and villages, not city areas and streets like "Bairiya, Muzaffarpur"), OpenStreetMap is asked
 * from this device too and `onMore` gets the merged list, best match first.
 */
export async function searchPlaces(
  body: { input: string; sessionToken?: string; near?: { lat: number; lng: number }; lang?: Lang },
  onMore?: (list: PlaceSuggestion[]) => void,
): Promise<PlaceSuggestion[]> {
  const key = [body.input.trim().toLowerCase(), body.near?.lat.toFixed(1), body.near?.lng.toFixed(1), body.lang].join('|');
  const hit = seen.get(key);
  if (hit) return hit;
  const keep = (r: PlaceSuggestion[]) => {
    // Google and Ola bill by session, so only free answers are kept.
    if (r.length && r[0]!.source !== 'google' && r[0]!.source !== 'ola') {
      if (seen.size >= 200) seen.delete(seen.keys().next().value!);
      seen.set(key, r);
    }
    return r;
  };
  const r = await api.maps.autocomplete(body);
  const paid = r[0]?.source === 'google' || r[0]?.source === 'ola';
  if (paid || answersQuery(body.input, r) || body.input.trim().length < 3) return keep(r);
  const more = osm(() => osmAutocomplete(body.input, body.near, { timeoutMs: OSM_TIMEOUT_MS })).then((o) => (o?.length ? mergeSuggestions(body.input, [r, o]) : r));
  if (!r.length || !onMore) return keep(await more);
  void more.then((m) => {
    keep(m);
    if (m !== r) onMore(m);
  });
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
