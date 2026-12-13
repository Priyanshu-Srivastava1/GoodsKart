// Imported first by helpers.ts: tests never call the free OpenStreetMap search over the internet.
process.env.FREE_GEOCODER ??= 'none';
process.env.NODE_ENV = 'test';
