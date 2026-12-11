// Imported first: Google Routes pointed at a local stub (no real key, no real Google call).
export const ROUTES_STUB_PORT = 4792;
process.env.MAPS_PROVIDER = 'google';
process.env.GOOGLE_MAPS_SERVER_KEY = 'e2e-server-key';
process.env.GOOGLE_ROUTES_URL = `http://127.0.0.1:${ROUTES_STUB_PORT}/directions/v2:computeRoutes`;
process.env.GOOGLE_PLACES_URL = `http://127.0.0.1:${ROUTES_STUB_PORT}/v1`;
process.env.GOOGLE_GEOCODE_URL = `http://127.0.0.1:${ROUTES_STUB_PORT}/maps/api/geocode/json`;
