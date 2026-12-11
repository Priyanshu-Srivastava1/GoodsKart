// Must be imported before anything reads config: DigiLocker pointed at the local stub in the test.
export const STUB_PORT = 4791;
process.env.VERIFICATION_PROVIDER = 'digilocker';
process.env.DIGILOCKER_BASE_URL = `http://127.0.0.1:${STUB_PORT}/public`;
process.env.DIGILOCKER_CLIENT_ID = 'e2e-client';
process.env.DIGILOCKER_CLIENT_SECRET = 'e2e-secret';
process.env.DIGILOCKER_REDIRECT_URI = 'https://api.example.test/api/v1/verification/digilocker/callback';
process.env.DIGILOCKER_APP_RETURN_URL = '';
process.env.VERIFICATION_MAX_CHECKS_PER_DAY = '50';
