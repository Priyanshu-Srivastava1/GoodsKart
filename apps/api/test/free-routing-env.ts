// Imported first: free road routes (no Google) pointed at a local OSRM stub.
export const OSRM_STUB_PORT = 4794;
process.env.MAPS_PROVIDER = 'none';
process.env.FREE_ROUTING = 'on';
process.env.OLA_MAPS_API_KEY = '';
process.env.OSRM_URL = `http://127.0.0.1:${OSRM_STUB_PORT}`;
process.env.TRACKING_MIN_INTERVAL_SECONDS = '1';
