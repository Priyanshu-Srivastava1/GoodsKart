// Imported first by helpers.ts: tests never call the free OpenStreetMap search over the internet.
process.env.FREE_GEOCODER ??= 'none';
process.env.NODE_ENV = 'test';
// Tests never call the public OSRM road-route server either (free-routing.e2e.test.ts uses a local stub).
process.env.FREE_ROUTING ??= 'off';
