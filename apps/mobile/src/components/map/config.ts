/**
 * Website map settings (public, baked into the website at build time).
 *
 * EXPO_PUBLIC_GOOGLE_MAPS_BROWSER_KEY: a Google Cloud key restricted to HTTP referrers (your website) and to the
 *   "Maps JavaScript API" only. It is visible to anyone who opens the site; the restrictions are what protect it.
 *   Address search, routes and geocoding never use this key: they go through our API with the server key.
 * EXPO_PUBLIC_GOOGLE_MAPS_MAP_ID: a Map ID from Google Cloud > Map Management (needed for the custom markers).
 *   Empty = Google's DEMO_MAP_ID, fine for development.
 * Without a browser key the website uses the free OpenStreetMap map (Leaflet).
 */
export const GOOGLE_BROWSER_KEY = (process.env.EXPO_PUBLIC_GOOGLE_MAPS_BROWSER_KEY ?? '').trim();
export const GOOGLE_MAP_ID = (process.env.EXPO_PUBLIC_GOOGLE_MAPS_MAP_ID ?? '').trim() || 'DEMO_MAP_ID';
export const INDIA_CENTER = { lat: 22.5, lng: 79 };
/** South-west and north-east corners of mainland India, for the first view before anything is chosen. */
export const INDIA_BOUNDS: [[number, number], [number, number]] = [[8, 68.5], [35.5, 97.4]];
