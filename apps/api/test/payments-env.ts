// Imported first: Razorpay test-mode keys pointed at a local stub of api.razorpay.com.
export const RZP_STUB_PORT = 4793;
export const KEY_SECRET = 'e2e_key_secret_0123456789';
export const WEBHOOK_SECRET = 'e2e_webhook_secret_abcdef';
process.env.RAZORPAY_KEY_ID = 'rzp_test_E2Estub000001';
process.env.RAZORPAY_KEY_SECRET = KEY_SECRET;
process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
process.env.RAZORPAY_API_BASE = `http://127.0.0.1:${RZP_STUB_PORT}`;
process.env.MAPS_PROVIDER = 'none';
