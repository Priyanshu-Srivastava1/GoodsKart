// Imported first by helpers.ts: tests never call the free OpenStreetMap search over the internet.
process.env.FREE_GEOCODER ??= 'none';
process.env.NODE_ENV = 'test';
// The suite asks for many codes from one address (sms-startmessaging.e2e.test.ts checks the real limits).
process.env.OTP_MAX_PER_ADDRESS_HOUR ??= '100000';
process.env.OTP_MAX_PER_DAY ??= '100000';
// Tests never call the public OSRM road-route server either (free-routing.e2e.test.ts uses a local stub).
process.env.FREE_ROUTING ??= 'off';
