import { decodeOsmPlaceId, osmAutocomplete, osmReverse, type MapsConfig, type PlaceResult, type PlaceSuggestion } from '@goodskart/shared-types';
import { api } from './api';

/**
 * Address search for every screen. Google (on the server) when it is set up; otherwise free OpenStreetMap
 * search straight from this device (villages, areas, PIN codes), and the server's city list as a last resort.
 */
let cfg: Promise<MapsConfig | null> | null = null;
const google = async () => {
  cfg ??= api.maps.config().catch(() => {
    cfg = null;
    return null;
  });
  return (await cfg)?.places === true;
};

type Lang = 'en' | 'hi';

export async function searchPlaces(body: { input: string; sessionToken?: string; near?: { lat: number; lng: number }; lang?: Lang }): Promise<PlaceSuggestion[]> {
  if (!(await google())) {
    try {
      const r = await osmAutocomplete(body.input, body.near);
      if (r.length) return r;
    } catch {
      // fall through to the server (city list)
    }
  }
  return api.maps.autocomplete(body);
}

export async function placeDetails(id: string, q: { sessionToken?: string; lang?: Lang } = {}): Promise<PlaceResult> {
  return decodeOsmPlaceId(id) ?? api.maps.place(id, q);
}

export async function reversePlace(lat: number, lng: number, lang: Lang = 'en'): Promise<PlaceResult> {
  if (!(await google())) {
    try {
      const r = await osmReverse(lat, lng);
      if (r) return r;
    } catch {
      // fall through to the server (nearest city)
    }
  }
  return api.maps.reverse(lat, lng, lang);
}
