// Imported first: Ola Maps answers from a local stub.
export const OLA_STUB_PORT = 4796;
process.env.MAPS_PROVIDER = 'none';
process.env.OLA_MAPS_API_KEY = 'test-key';
process.env.OLA_MAPS_URL = `http://127.0.0.1:${OLA_STUB_PORT}`;
