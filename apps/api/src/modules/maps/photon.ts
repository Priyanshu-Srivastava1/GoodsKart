import { BadRequestException } from '@nestjs/common';
import { decodeOsmPlaceId, osmAutocomplete, osmReverse, type PlaceResult, type PlaceSuggestion } from '@goodskart/shared-types';
import { config } from '../../config/config';

/**
 * Server side of the free OpenStreetMap search (see shared-types osm-places). The website also calls Photon
 * straight from the browser, because Photon may refuse cloud servers. Cached, with an honest User-Agent.
 */
const TTL_MS = 24 * 60 * 60_000;
const MAX_ENTRIES = 3000;
const opts = () => ({ baseUrl: config.maps.photonUrl, headers: { 'User-Agent': 'GoodsKart/0.1 (logistics app; https://goodskart-mobile.vercel.app)' }, timeoutMs: 2500 });

/** After a failure, leave the service alone for a while: each try would keep someone typing waiting for seconds. */
const PAUSE_MS = 60_000;
let downUntil = 0;

const cache = new Map<string, { at: number; v: unknown }>();
async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.v as T;
  if (Date.now() < downUntil) throw new Error('Photon did not answer a moment ago');
  let v: T;
  try {
    v = await load();
  } catch (e) {
    downUntil = Date.now() + PAUSE_MS;
    throw e;
  }
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), v });
  return v;
}

export function photonDetails(id: string): PlaceResult {
  const r = decodeOsmPlaceId(id);
  if (!r) throw new BadRequestException({ message: 'Bad place id', code: 'BAD_PLACE' });
  return r;
}

export function photonAutocomplete(input: string, near?: { lat: number; lng: number }): Promise<PlaceSuggestion[]> {
  const key = `a:${input.trim().toLowerCase()}:${near ? `${near.lat.toFixed(1)},${near.lng.toFixed(1)}` : ''}`;
  return cached(key, () => osmAutocomplete(input, near, opts()));
}

export function photonReverse(lat: number, lng: number): Promise<PlaceResult | null> {
  return cached(`r:${lat.toFixed(4)},${lng.toFixed(4)}`, () => osmReverse(lat, lng, opts()));
}
