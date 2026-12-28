import { randomUUID } from 'node:crypto';
import { BadRequestException, Body, Controller, Get, Global, HttpException, HttpStatus, Injectable, Logger, Module, type OnModuleInit, Param, Post, Query } from '@nestjs/common';
import {
  answersQuery,
  ASSUMED_TRUCK_SPEED_KMPH,
  cityLabel,
  findCity,
  haversineKm,
  INDIAN_CITIES,
  mergeSuggestions,
  nearestCity,
  roadDistanceKm,
  type MapsConfig,
  type PlaceResult,
  type PlaceSuggestion,
  type RouteOption,
  type RoutePlan,
  type RouteSource,
} from '@goodskart/shared-types';
import {
  placeAutocompleteSchema,
  placeDetailsQuerySchema,
  reverseGeocodeQuerySchema,
  routeRequestSchema,
  type PlaceAutocompleteInput,
  type PlaceDetailsQuery,
  type ReverseGeocodeQuery,
  type RouteRequestInput,
} from '@goodskart/validation';
import { CurrentUser, type AuthUser } from '../../common/auth';
import { ZodPipe } from '../../common/zod.pipe';
import { config } from '../../config/config';
import type { LatLng } from '../../common/geo';
import { photonAutocomplete, photonDetails, photonReverse } from './photon';
import { decodeIndexId, placeIndex, rowToPlace } from './place-index';

export interface RouteResult {
  distanceKm: number;
  durationMinutes: number;
  /** Google encoded polyline, or null for an estimate. */
  polyline: string | null;
  source: RouteSource;
}

const TIMEOUT_MS = 8000;
const CACHE_MS = 10 * 60_000;
const CACHE_MAX = 500;
/** Free routes give car times; a loaded truck on Indian roads is slower. Assumption, not measured. */
const TRUCK_TIME_FACTOR = 1.3;

/**
 * Straight line x1.3 at the assumed truck speed. What every screen shows when maps are not configured.
 * `live` (a moving truck's ETA): no 5 km minimum and 0.1 km steps, so the last kilometres still count down.
 */
export function estimateRoute(from: LatLng, to: LatLng, live = false): RouteResult {
  const raw = haversineKm(from, to) * 1.3;
  const km = live ? (raw < 10 ? Math.round(raw * 10) / 10 : Math.round(raw)) : roadDistanceKm(from, to);
  return { distanceKm: km, durationMinutes: Math.max(live ? 1 : 0, Math.round((km / ASSUMED_TRUCK_SPEED_KMPH) * 60)), polyline: null, source: 'estimate' };
}

/**
 * Road routes and ETAs. Google Routes API (computeRoutes) when MAPS_PROVIDER=google and GOOGLE_MAPS_SERVER_KEY
 * are set; otherwise, or when Google fails, an estimate that is labelled as one. The key stays on the server.
 */
@Injectable()
export class MapsService implements OnModuleInit {
  private readonly log = new Logger('Maps');
  private readonly cache = new Map<string, { at: number; r: RouteResult }>();

  get config(): MapsConfig {
    const on = config.maps.provider === 'google';
    return { provider: config.maps.provider, routing: on, places: on || !!config.maps.olaKey };
  }

  /** Read our own place list at start, so the first person to search does not wait for it. */
  onModuleInit() {
    if (config.maps.provider !== 'google' && !config.maps.olaKey && config.maps.freeGeocoder === 'photon' && !placeIndex()) this.log.warn('Place list is missing: address search knows only the main cities');
  }

  private readonly usage = new Map<string, { at: number; n: number }>();

  /** Simple per-user limit on Google-backed calls, so one account can't run up the Maps bill. */
  limit(userId: string) {
    const now = Date.now();
    const u = this.usage.get(userId);
    if (!u || now - u.at > 60_000) {
      if (this.usage.size > 5000) this.usage.clear();
      this.usage.set(userId, { at: now, n: 1 });
      return;
    }
    if (++u.n > config.maps.userRequestsPerMinute) {
      throw new HttpException({ message: 'Too many map searches. Wait a minute and try again.', code: 'MAPS_RATE_LIMIT' }, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  // ------------------------------------------------------------------ route plan (Book a Truck screen)

  /**
   * Route options for pickup → drop: distance, traffic-aware time, time without traffic, alternatives and
   * Google's toll estimate when Google returns one. Without Google: one labelled estimate, no polyline.
   */
  async plan(input: RouteRequestInput): Promise<RoutePlan> {
    if (config.maps.provider !== 'google') {
      // Ola Maps or OpenStreetMap road route (no live traffic), else the labelled straight-line estimate.
      const r = await this.freeRoute(input.origin, input.destination);
      return { source: r.source === 'road' ? 'road' : 'estimate', routes: [{ distanceKm: r.distanceKm, durationMinutes: r.durationMinutes, staticDurationMinutes: null, polyline: r.polyline, label: null, tolls: null, trafficAware: false }] };
    }
    try {
      return { source: 'google', routes: await this.googlePlan(input) };
    } catch (e) {
      this.log.warn(`Google Routes (plan) failed, using an estimate: ${(e as Error).message}`);
      const est = estimateRoute(input.origin, input.destination);
      return { source: 'estimate', routes: [{ distanceKm: est.distanceKm, durationMinutes: est.durationMinutes, staticDurationMinutes: null, polyline: null, label: null, tolls: null, trafficAware: false }] };
    }
  }

  private async googlePlan(input: RouteRequestInput): Promise<RouteOption[]> {
    const ll = (p: LatLng) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });
    const fields = ['routes.distanceMeters', 'routes.duration', 'routes.staticDuration', 'routes.polyline.encodedPolyline', 'routes.description', 'routes.travelAdvisory.tollInfo'];
    const res = await fetch(config.maps.googleRoutesUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': config.maps.googleKey, 'X-Goog-FieldMask': fields.join(',') },
      body: JSON.stringify({
        origin: ll(input.origin),
        destination: ll(input.destination),
        travelMode: 'DRIVE',
        routingPreference: 'TRAFFIC_AWARE',
        computeAlternativeRoutes: input.alternatives,
        extraComputations: ['TOLLS'],
        routeModifiers: { vehicleInfo: { emissionType: 'DIESEL' } },
        units: 'METRIC',
        regionCode: 'IN',
        languageCode: 'en-IN',
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    type GRoute = { distanceMeters?: number; duration?: string; staticDuration?: string; description?: string; polyline?: { encodedPolyline?: string }; travelAdvisory?: { tollInfo?: { estimatedPrice?: { currencyCode?: string; units?: string; nanos?: number }[] } } };
    const body = (await res.json().catch(() => ({}))) as { routes?: GRoute[]; error?: { message?: string } };
    if (!res.ok) throw new Error(`HTTP ${res.status} ${body.error?.message ?? ''}`.trim());
    const mins = (d?: string) => (d ? Math.max(1, Math.round(Number.parseFloat(d.replace(/s$/, '')) / 60)) : null);
    const routes = (body.routes ?? []).filter((r) => r.distanceMeters != null && r.duration).map((r): RouteOption => {
      const price = r.travelAdvisory?.tollInfo?.estimatedPrice?.[0];
      const tolls = price ? { amount: Number(price.units ?? 0) * 100 + Math.round((price.nanos ?? 0) / 1e7), currency: price.currencyCode ?? 'INR' } : null;
      return {
        distanceKm: Math.max(1, Math.round(r.distanceMeters! / 1000)),
        durationMinutes: mins(r.duration)!,
        staticDurationMinutes: mins(r.staticDuration),
        polyline: r.polyline?.encodedPolyline ?? null,
        label: r.description || null,
        tolls,
        trafficAware: true,
      };
    });
    if (!routes.length) throw new Error('No road route between these points');
    return routes;
  }

  // ------------------------------------------------------------------ address search

  /** Address / city / PIN code suggestions. Google Places (New) when set up, else the built-in city list. */
  async autocomplete(input: PlaceAutocompleteInput): Promise<PlaceSuggestion[]> {
    if (config.maps.provider !== 'google') return config.maps.olaKey ? this.olaSuggestions(input) : this.freeSuggestions(input);
    try {
      const res = await fetch(`${config.maps.googlePlacesUrl}/places:autocomplete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': config.maps.googleKey },
        body: JSON.stringify({
          input: input.input,
          sessionToken: input.sessionToken,
          includedRegionCodes: ['in'],
          languageCode: input.lang === 'hi' ? 'hi' : 'en-IN',
          regionCode: 'in',
          ...(input.near ? { locationBias: { circle: { center: { latitude: input.near.lat, longitude: input.near.lng }, radius: 50_000 } } } : {}),
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const body = (await res.json().catch(() => ({}))) as {
        suggestions?: { placePrediction?: { placeId?: string; text?: { text?: string }; structuredFormat?: { mainText?: { text?: string }; secondaryText?: { text?: string } } } }[];
        error?: { message?: string };
      };
      if (!res.ok) throw new Error(`HTTP ${res.status} ${body.error?.message ?? ''}`.trim());
      const out: PlaceSuggestion[] = (body.suggestions ?? []).flatMap((s) => {
        const p = s.placePrediction;
        if (!p?.placeId) return [];
        return [{ id: p.placeId, main: p.structuredFormat?.mainText?.text ?? p.text?.text ?? '', secondary: p.structuredFormat?.secondaryText?.text ?? '', source: 'google' as const }];
      });
      // PIN codes: Places sometimes returns nothing for a bare 6-digit PIN; the Geocoding API knows them.
      if (!out.length && /^\d{6}$/.test(input.input)) out.push({ id: `pin:${input.input}`, main: input.input, secondary: 'PIN code', source: 'google' });
      return out;
    } catch (e) {
      this.log.warn(`Places autocomplete failed: ${(e as Error).message}`);
      throw new HttpException({ message: 'Address search is not working right now. Try again, or pick the place on the map.', code: 'PLACES_FAILED' }, HttpStatus.BAD_GATEWAY);
    }
  }

  // ------------------------------------------------------------------ Ola Maps (Google-style responses)

  private async ola<T>(path: string, params: Record<string, string>): Promise<T> {
    const qs = new URLSearchParams({ ...params, api_key: config.maps.olaKey });
    const res = await fetch(`${config.maps.olaUrl}${path}?${qs}`, { headers: { 'X-Request-Id': randomUUID() }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    const b = (await res.json().catch(() => ({}))) as T & { status?: string; error_message?: string };
    if (!res.ok) throw new Error(`Ola ${path} HTTP ${res.status} ${b.error_message ?? JSON.stringify(b).slice(0, 200)}`.trim());
    return b;
  }

  private async olaSuggestions(input: PlaceAutocompleteInput): Promise<PlaceSuggestion[]> {
    try {
      const b = await this.ola<{
        predictions?: { place_id?: string; description?: string; structured_formatting?: { main_text?: string; secondary_text?: string }; geometry?: { location?: { lat?: number; lng?: number } } }[];
      }>('/places/v1/autocomplete', { input: input.input, language: input.lang === 'hi' ? 'hi' : 'en', ...(input.near ? { location: `${input.near.lat},${input.near.lng}` } : {}) });
      const out = (b.predictions ?? []).flatMap((p): PlaceSuggestion[] => {
        if (!p.place_id || p.place_id.length > 300) return [];
        const main = p.structured_formatting?.main_text ?? p.description?.split(',')[0] ?? '';
        const secondary = p.structured_formatting?.secondary_text ?? p.description?.split(',').slice(1).join(',').trim() ?? '';
        // Ola sends the point with each suggestion: keep it in the id so choosing it still works if details fail.
        const loc = p.geometry?.location;
        const at = loc && Number.isFinite(loc.lat) && Number.isFinite(loc.lng) ? `@${loc.lat!.toFixed(6)},${loc.lng!.toFixed(6)}` : '';
        return main ? [{ id: `ola:${p.place_id}${at}`, main, secondary, source: 'ola', ...(at ? { lat: loc!.lat!, lng: loc!.lng! } : {}) }] : [];
      });
      if (out.length) return out.slice(0, 8);
    } catch (e) {
      this.log.warn(`Ola autocomplete failed: ${(e as Error).message}`);
    }
    return this.freeSuggestions(input);
  }

  private async olaDetails(id: string, lang: 'en' | 'hi'): Promise<PlaceResult> {
    type R = { name?: string; formatted_address?: string; geometry?: { location?: { lat: number; lng: number } }; address_components?: { long_name: string; short_name: string; types: string[] }[] };
    const m = /^(.+?)@(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(id);
    const placeId = m ? m[1]! : id;
    const at = m ? { lat: Number(m[2]), lng: Number(m[3]) } : null;
    try {
      const b = await this.ola<{ result?: R }>('/places/v1/details', { place_id: placeId, ...(lang === 'hi' ? { language: 'hi' } : {}) });
      const r = b.result;
      const loc = r?.geometry?.location;
      if (!r || !loc) throw new Error('no result');
      const address = r.name && r.formatted_address && !r.formatted_address.startsWith(r.name) ? `${r.name}, ${r.formatted_address}` : (r.formatted_address ?? r.name ?? '');
      return { ...toPlace(loc.lat, loc.lng, address, (r.address_components ?? []).map((c) => ({ long: c.long_name, short: c.short_name, types: c.types }))), source: 'ola' };
    } catch (e) {
      if (e instanceof HttpException) throw e;
      this.log.warn(`Ola place details failed: ${(e as Error).message}`);
      // The suggestion carried its point: use it with the address at that point.
      if (at && Math.abs(at.lat) <= 90 && Math.abs(at.lng) <= 180) return this.reverse(at, lang);
      throw new HttpException({ message: 'Could not open this place. Try again, or pick it on the map.', code: 'PLACES_FAILED' }, HttpStatus.BAD_GATEWAY);
    }
  }

  private async olaReverse(p: LatLng, lang: 'en' | 'hi'): Promise<PlaceResult | null> {
    type R = { formatted_address?: string; address_components?: { long_name: string; short_name: string; types: string[] }[] };
    const b = await this.ola<{ results?: R[]; geocodingResults?: R[] }>('/places/v1/reverse-geocode', { latlng: `${p.lat},${p.lng}`, ...(lang === 'hi' ? { language: 'hi' } : {}) });
    const r = b.results?.[0] ?? b.geocodingResults?.[0];
    if (!r) return null;
    return { ...toPlace(p.lat, p.lng, r.formatted_address ?? '', (r.address_components ?? []).map((c) => ({ long: c.long_name, short: c.short_name, types: c.types }))), source: 'ola' };
  }

  /** No Google or Ola: our own place list first (instant), then OpenStreetMap for what it lacks, then the city list. */
  private async freeSuggestions(input: PlaceAutocompleteInput): Promise<PlaceSuggestion[]> {
    if (config.maps.freeGeocoder === 'photon') {
      const own = placeIndex()?.search(input.input, input.near) ?? [];
      // Our list knows towns, villages and PIN codes, not city areas and streets ("Bairiya, Muzaffarpur"). When its
      // best answer is not the place typed, ask OpenStreetMap too and put the closer matches first.
      if (own.length && answersQuery(input.input, own)) return own;
      try {
        const out = await photonAutocomplete(input.input, input.near);
        if (out.length || own.length) return mergeSuggestions(input.input, [out, own]);
      } catch (e) {
        if (own.length) return own;
        this.log.warn(`Free address search failed, using the city list: ${(e as Error).message}`);
      }
    }
    return citySuggestions(input.input);
  }

  /** Coordinates and address parts for a suggestion. */
  async details(id: string, sessionToken: string | undefined, lang: 'en' | 'hi'): Promise<PlaceResult> {
    if (id.startsWith('ola:') && config.maps.olaKey) return this.olaDetails(id.slice(4), lang);
    if (id.startsWith('osm:')) {
      if (id.length > 900) throw new BadRequestException({ message: 'Bad place id', code: 'BAD_PLACE' });
      return photonDetails(id);
    }
    if (id.startsWith('in:')) {
      const place = decodeIndexId(id);
      if (!place) throw new BadRequestException({ message: 'Bad place id', code: 'BAD_PLACE' });
      return place;
    }
    if (id.length > 320) throw new BadRequestException({ message: 'Bad place id', code: 'BAD_PLACE' });
    if (id.startsWith('city:')) {
      const [name, state] = id.slice(5).split('|');
      const c = findCity(name ?? '', state);
      if (!c) throw new BadRequestException({ message: 'Unknown city', code: 'UNKNOWN_CITY' });
      return { lat: c.lat, lng: c.lng, address: cityLabel(c), city: c.name, state: c.state, pincode: null, source: 'cities', approximate: true };
    }
    if (config.maps.provider !== 'google') throw new BadRequestException({ message: 'Address search needs the Google Maps key on the server', code: 'MAPS_NOT_CONFIGURED' });
    if (id.startsWith('pin:')) {
      const r = await this.geocode(`components=${encodeURIComponent(`postal_code:${id.slice(4)}|country:IN`)}`, lang);
      if (!r) throw new BadRequestException({ message: 'We could not find this PIN code', code: 'PLACE_NOT_FOUND' });
      return r;
    }
    if (!/^[A-Za-z0-9_-]{10,300}$/.test(id)) throw new BadRequestException({ message: 'Bad place id', code: 'BAD_PLACE' });
    const qs = new URLSearchParams({ languageCode: lang === 'hi' ? 'hi' : 'en-IN', regionCode: 'in', ...(sessionToken ? { sessionToken } : {}) });
    try {
      const res = await fetch(`${config.maps.googlePlacesUrl}/places/${id}?${qs}`, {
        headers: { 'X-Goog-Api-Key': config.maps.googleKey, 'X-Goog-FieldMask': 'id,formattedAddress,location,addressComponents,displayName' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const b = (await res.json().catch(() => ({}))) as {
        formattedAddress?: string;
        displayName?: { text?: string };
        location?: { latitude?: number; longitude?: number };
        addressComponents?: { longText?: string; shortText?: string; types?: string[] }[];
        error?: { message?: string };
      };
      if (!res.ok || b.location?.latitude == null || b.location.longitude == null) throw new Error(`HTTP ${res.status} ${b.error?.message ?? ''}`.trim());
      const parts = (b.addressComponents ?? []).map((c) => ({ long: c.longText ?? '', short: c.shortText ?? '', types: c.types ?? [] }));
      const name = b.displayName?.text;
      const address = name && b.formattedAddress && !b.formattedAddress.startsWith(name) ? `${name}, ${b.formattedAddress}` : (b.formattedAddress ?? name ?? '');
      return toPlace(b.location.latitude, b.location.longitude, address, parts);
    } catch (e) {
      if (e instanceof HttpException) throw e;
      this.log.warn(`Place details failed: ${(e as Error).message}`);
      throw new HttpException({ message: 'Could not open this place. Try again, or pick it on the map.', code: 'PLACES_FAILED' }, HttpStatus.BAD_GATEWAY);
    }
  }

  /** Address for a point tapped on the map (or GPS). Google Geocoding when set up, else the nearest listed city. */
  async reverse(p: LatLng, lang: 'en' | 'hi'): Promise<PlaceResult> {
    if (config.maps.provider === 'google') {
      try {
        const r = await this.geocode(`latlng=${p.lat},${p.lng}`, lang);
        if (r) return { ...r, lat: p.lat, lng: p.lng };
      } catch (e) {
        this.log.warn(`Reverse geocoding failed, using the nearest city: ${(e as Error).message}`);
      }
    } else {
      if (config.maps.olaKey) {
        try {
          const r = await this.olaReverse(p, lang);
          if (r) return r;
        } catch (e) {
          this.log.warn(`Ola reverse geocoding failed, trying the free lookup: ${(e as Error).message}`);
        }
      }
      if (config.maps.freeGeocoder === 'photon') return this.freeReverse(p);
    }
    return nearestPlace(p);
  }

  /** OpenStreetMap / our own place list for a point, else the nearest listed city. */
  private async freeReverse(p: LatLng): Promise<PlaceResult> {
    {
      const own = placeIndex()?.nearest(p);
      if (own) return { ...rowToPlace(own), lat: p.lat, lng: p.lng };
      try {
        const r = await photonReverse(p.lat, p.lng);
        if (r) return r;
      } catch (e) {
        this.log.warn(`Free reverse geocoding failed, using the nearest city: ${(e as Error).message}`);
      }
    }
    return nearestPlace(p);
  }

  private async geocode(query: string, lang: 'en' | 'hi'): Promise<PlaceResult | null> {
    const url = `${config.maps.googleGeocodeUrl}?${query}&region=in&language=${lang === 'hi' ? 'hi' : 'en'}&key=${encodeURIComponent(config.maps.googleKey)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const b = (await res.json().catch(() => ({}))) as {
      status?: string;
      error_message?: string;
      results?: { formatted_address?: string; geometry?: { location?: { lat: number; lng: number } }; address_components?: { long_name: string; short_name: string; types: string[] }[] }[];
    };
    if (b.status === 'ZERO_RESULTS') return null;
    if (!res.ok || b.status !== 'OK') throw new Error(`Geocoding ${b.status ?? res.status} ${b.error_message ?? ''}`.trim());
    const r = b.results?.[0];
    const loc = r?.geometry?.location;
    if (!r || !loc) return null;
    return toPlace(loc.lat, loc.lng, r.formatted_address ?? '', (r.address_components ?? []).map((c) => ({ long: c.long_name, short: c.short_name, types: c.types })));
  }

  /**
   * Road route from → to. `live` asks for traffic-aware timing (used for the truck's ETA; costs more on Google).
   * Never throws: falls back to an estimate.
   */
  async route(from: LatLng, to: LatLng, opts: { live?: boolean; polyline?: boolean } = {}): Promise<RouteResult> {
    if (config.maps.provider !== 'google') return this.freeRoute(from, to, !!opts.live);
    const key = [from.lat.toFixed(3), from.lng.toFixed(3), to.lat.toFixed(3), to.lng.toFixed(3), opts.live ? 1 : 0, opts.polyline ? 1 : 0].join(',');
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.r;
    try {
      const r = await this.google(from, to, opts);
      if (this.cache.size >= CACHE_MAX) this.cache.delete(this.cache.keys().next().value!);
      this.cache.set(key, { at: Date.now(), r });
      return r;
    } catch (e) {
      this.log.warn(`Google Routes failed, using an estimate: ${(e as Error).message}`);
      return estimateRoute(from, to, !!opts.live);
    }
  }

  /** Earliest time the next free routing call may start (the public OSRM server allows about one request a second). */
  private freeNext = 0;

  /**
   * Free road route (no Google): Ola Maps Directions if OLA_MAPS_API_KEY is set, else OSRM (OpenStreetMap).
   * Both give car times without live traffic, so the time is stretched by TRUCK_TIME_FACTOR for a loaded truck.
   * Cached like Google. Calls to the public OSRM server are spaced a second apart (a caller waits its turn, up to
   * 3 s, instead of getting a straight-line guess); on any failure, or a longer queue, it falls back to the
   * labelled estimate.
   */
  private async freeRoute(from: LatLng, to: LatLng, live = false): Promise<RouteResult> {
    if (!config.maps.freeRouting) return estimateRoute(from, to, live);
    const key = ['free', from.lat.toFixed(3), from.lng.toFixed(3), to.lat.toFixed(3), to.lng.toFixed(3)].join(',');
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.r;
    if (!config.maps.olaKey) {
      const now = Date.now();
      const wait = this.freeNext - now;
      if (wait > 3000) return estimateRoute(from, to, live);
      this.freeNext = Math.max(now, this.freeNext) + 1000;
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    }
    try {
      let raw: { meters: number; seconds: number; polyline: string | null };
      try {
        raw = config.maps.olaKey ? await this.olaRoute(from, to) : await this.osrmRoute(from, to);
      } catch (e) {
        if (!config.maps.olaKey) throw e;
        this.log.warn(`Ola route failed, trying OpenStreetMap: ${(e as Error).message}`);
        raw = await this.osrmRoute(from, to);
      }
      const r: RouteResult = {
        distanceKm: Math.max(1, Math.round(raw.meters / 1000)),
        durationMinutes: Math.max(1, Math.round((raw.seconds * TRUCK_TIME_FACTOR) / 60)),
        polyline: raw.polyline,
        source: 'road',
      };
      if (this.cache.size >= CACHE_MAX) this.cache.delete(this.cache.keys().next().value!);
      this.cache.set(key, { at: Date.now(), r });
      return r;
    } catch (e) {
      this.log.warn(`Free road route failed, using an estimate: ${(e as Error).message}`);
      return estimateRoute(from, to, live);
    }
  }

  private async osrmRoute(from: LatLng, to: LatLng): Promise<{ meters: number; seconds: number; polyline: string | null }> {
    // Full detail for short legs (street level near the truck); simplified for long trips (smaller answer).
    const overview = haversineKm(from, to) < 60 ? 'full' : 'simplified';
    const url = `${config.maps.osrmUrl}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=${overview}&geometries=polyline&alternatives=false&steps=false`;
    const res = await fetch(url, { headers: { 'User-Agent': 'GoodsKart/1.0' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    const b = (await res.json().catch(() => ({}))) as { code?: string; message?: string; routes?: { distance?: number; duration?: number; geometry?: string }[] };
    const r = b.routes?.[0];
    if (!res.ok || b.code !== 'Ok' || !r || r.distance == null || r.duration == null) throw new Error(`OSRM HTTP ${res.status} ${b.code ?? ''} ${b.message ?? ''}`.trim());
    return { meters: r.distance, seconds: r.duration, polyline: r.geometry ?? null };
  }

  private async olaRoute(from: LatLng, to: LatLng): Promise<{ meters: number; seconds: number; polyline: string | null }> {
    const qs = new URLSearchParams({ origin: `${from.lat},${from.lng}`, destination: `${to.lat},${to.lng}`, alternatives: 'false', steps: 'false', overview: 'full', api_key: config.maps.olaKey });
    const res = await fetch(`${config.maps.olaUrl}/routing/v1/directions?${qs}`, { method: 'POST', headers: { 'X-Request-Id': randomUUID() }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    const b = (await res.json().catch(() => ({}))) as { routes?: { overview_polyline?: string; legs?: { distance?: number; duration?: number }[] }[]; error_message?: string };
    const r = b.routes?.[0];
    const legs = r?.legs ?? [];
    if (!res.ok || !r || !legs.length) throw new Error(`Ola directions HTTP ${res.status} ${b.error_message ?? ''}`.trim());
    return { meters: legs.reduce((s, l) => s + (l.distance ?? 0), 0), seconds: legs.reduce((s, l) => s + (l.duration ?? 0), 0), polyline: r.overview_polyline ?? null };
  }

  private async google(from: LatLng, to: LatLng, opts: { live?: boolean; polyline?: boolean }): Promise<RouteResult> {
    const ll = (p: LatLng) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });
    const fields = ['routes.distanceMeters', 'routes.duration', ...(opts.polyline ? ['routes.polyline.encodedPolyline'] : [])];
    const res = await fetch(config.maps.googleRoutesUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': config.maps.googleKey, 'X-Goog-FieldMask': fields.join(',') },
      body: JSON.stringify({
        origin: ll(from),
        destination: ll(to),
        travelMode: 'DRIVE',
        routingPreference: opts.live ? 'TRAFFIC_AWARE' : 'TRAFFIC_UNAWARE',
        units: 'METRIC',
        regionCode: 'IN',
        languageCode: 'en-IN',
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = (await res.json().catch(() => ({}))) as { routes?: { distanceMeters?: number; duration?: string; polyline?: { encodedPolyline?: string } }[]; error?: { message?: string } };
    if (!res.ok) throw new Error(`HTTP ${res.status} ${body.error?.message ?? ''}`.trim());
    const r = body.routes?.[0];
    if (!r || r.distanceMeters == null || !r.duration) throw new Error('No road route between these points');
    const seconds = Number.parseFloat(r.duration.replace(/s$/, ''));
    return {
      distanceKm: Math.max(1, Math.round(r.distanceMeters / 1000)),
      durationMinutes: Math.max(1, Math.round(seconds / 60)),
      polyline: r.polyline?.encodedPolyline ?? null,
      source: 'google',
    };
  }
}

/** Built-in city list search (no Google key): name or state starts with / contains the text. */
export function citySuggestions(q: string): PlaceSuggestion[] {
  const n = q.trim().toLowerCase();
  const scored = INDIAN_CITIES.map((c) => {
    const name = c.name.toLowerCase();
    const score = name.startsWith(n) ? 0 : name.includes(n) ? 1 : c.state.toLowerCase().startsWith(n) ? 2 : -1;
    return { c, score };
  }).filter((x) => x.score >= 0);
  return scored
    .sort((a, b) => a.score - b.score || a.c.name.localeCompare(b.c.name))
    .slice(0, 8)
    .map(({ c }) => ({ id: `city:${c.name}|${c.state}`, main: c.name, secondary: c.state, source: 'cities' }));
}

type Part = { long: string; short: string; types: string[] };

/** Google writes the country as "IN"; Ola Maps writes "India" (or the Hindi name) in both fields. */
const INDIA = /^(in|ind|india|bharat|भारत|इंडिया)$/i;

/** Google address parts → GoodsKart place. Only places in India are accepted. */
function toPlace(lat: number, lng: number, address: string, parts: Part[]): PlaceResult {
  const get = (...types: string[]) => types.map((t) => parts.find((p) => p.types.includes(t))?.long).find(Boolean);
  const country = parts.find((p) => p.types.includes('country'));
  if (country && ![country.short, country.long].some((x) => INDIA.test(x?.trim() ?? ''))) throw new BadRequestException({ message: 'Choose a place in India', code: 'OUTSIDE_INDIA' });
  const state = get('administrative_area_level_1');
  const city = get('locality', 'administrative_area_level_3', 'administrative_area_level_2', 'sublocality_level_1', 'sublocality');
  // Fall back to the nearest listed city for missing parts (rural points).
  const near = !city || !state ? nearestCity({ lat, lng }).city : null;
  return {
    lat,
    lng,
    address: address.replace(/, India$/, '').slice(0, 160) || `${city ?? near?.name}`,
    city: (city ?? near!.name).slice(0, 60),
    state: (state ?? near!.state).slice(0, 60),
    pincode: get('postal_code') ?? null,
    source: 'google',
    approximate: false,
  };
}

@Controller('maps')
export class MapsController {
  constructor(private readonly maps: MapsService) {}

  /** Signed-in apps: is Google routing / address search on? (No keys are returned.) */
  @Get('config')
  get(): MapsConfig {
    return this.maps.config;
  }

  @Post('places/autocomplete')
  autocomplete(@CurrentUser() u: AuthUser, @Body(new ZodPipe(placeAutocompleteSchema)) body: PlaceAutocompleteInput) {
    // Our own place list costs nothing, and someone typing two addresses easily passes the limit.
    if (this.maps.config.places || (config.maps.freeGeocoder === 'photon' && !placeIndex())) this.maps.limit(u.sub);
    return this.maps.autocomplete(body);
  }

  @Get('places/:id')
  details(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query(new ZodPipe(placeDetailsQuerySchema)) q: PlaceDetailsQuery) {
    if (this.maps.config.places || config.maps.freeGeocoder === 'photon') this.maps.limit(u.sub);
    return this.maps.details(id, q.sessionToken, q.lang);
  }

  @Get('reverse')
  reverse(@CurrentUser() u: AuthUser, @Query(new ZodPipe(reverseGeocodeQuerySchema)) q: ReverseGeocodeQuery) {
    if (this.maps.config.places || config.maps.freeGeocoder === 'photon') this.maps.limit(u.sub);
    return this.maps.reverse({ lat: q.lat, lng: q.lng }, q.lang);
  }

  @Post('route')
  route(@CurrentUser() u: AuthUser, @Body(new ZodPipe(routeRequestSchema)) body: RouteRequestInput) {
    if (this.maps.config.routing) this.maps.limit(u.sub);
    return this.maps.plan(body);
  }
}

@Global()
@Module({ controllers: [MapsController], providers: [MapsService], exports: [MapsService] })
export class MapsModule {}

/** The nearest listed city for a point (last resort when no address service answers). */
function nearestPlace(p: LatLng): PlaceResult {
  const n = nearestCity(p);
  return { lat: p.lat, lng: p.lng, address: n.km < 3 ? cityLabel(n.city) : `Near ${n.city.name} (${Math.round(n.km)} km)`, city: n.city.name, state: n.city.state, pincode: null, source: 'cities', approximate: true };
}
