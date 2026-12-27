import type { PhoneLoginMethod } from '@goodskart/shared-types';

/** Typed, validated environment. Fails fast in production if a secret is missing or weak. */
function required(name: string, devDefault: string): string {
  const v = process.env[name];
  if (v && v.length > 0) return v;
  if (process.env.NODE_ENV === 'production') throw new Error(`Missing required env var ${name}`);
  return devDefault;
}

function secret(name: string): string {
  const v = required(name, `dev-only-${name.toLowerCase()}-change-me-0123456789`);
  if (process.env.NODE_ENV === 'production' && v.length < 32) throw new Error(`${name} must be at least 32 characters`);
  return v;
}

const websiteUrl = (process.env.WEBSITE_URL ?? '').trim().replace(/\/+$/, '');

export const config = {
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID?.trim() || 'goodskart-33e44',
  /** The password admin (prisma/seed.ts), and the one Google account that may also open it. Empty = Google sign-in off. */
  admin: {
    email: (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase(),
    googleEmail: (process.env.ADMIN_GOOGLE_EMAIL ?? '').trim().toLowerCase(),
  },
  isProd: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT ?? 4000),
  corsOrigins: (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)
    .concat(websiteUrl ? [websiteUrl] : []),
  databaseUrl: required('DATABASE_URL', 'postgresql://goodskart:goodskart@localhost:5432/goodskart?schema=public'),
  jwt: {
    accessSecret: secret('JWT_ACCESS_SECRET'),
    accessTtlSeconds: Number(process.env.ACCESS_TOKEN_TTL_SECONDS ?? 15 * 60),
    refreshTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 30),
  },
  otp: {
    secret: secret('OTP_SECRET'),
    ttlSeconds: 5 * 60,
    resendAfterSeconds: Number(process.env.OTP_RESEND_SECONDS ?? 30),
    maxPerHour: Number(process.env.OTP_MAX_PER_HOUR ?? 5),
    /** Every SMS costs money, so one visitor (address) and the whole site have a limit too. */
    maxPerAddressPerHour: Number(process.env.OTP_MAX_PER_ADDRESS_HOUR ?? 20),
    maxPerDay: Number(process.env.OTP_MAX_PER_DAY ?? 200),
    maxAttempts: 5,
    devLog: process.env.OTP_DEV_LOG === 'true' && process.env.NODE_ENV !== 'production',
  },
  /**
   * How a mobile number is proven at sign-in. whatsapp: WhatsApp once its three values are set, an SMS code until then.
   * sms: always an SMS code. SMS goes through StartMessaging once its key is set, and through Firebase until then;
   * firebase: SMS through Firebase even with that key. See phoneLoginMethod().
   */
  phoneLogin: (process.env.PHONE_LOGIN ?? 'whatsapp').trim().toLowerCase(),
  whatsapp: {
    /** Our own WhatsApp number, digits only with country code. People send their sign-in code to it. */
    number: (process.env.WHATSAPP_NUMBER ?? '').replace(/\D/g, '').replace(/^(?=[6-9]\d{9}$)/, '91'),
    /** Meta app secret: proves an incoming message really comes from WhatsApp. */
    appSecret: (process.env.WHATSAPP_APP_SECRET ?? '').trim(),
    /** Any words you choose; typed once more on the Meta webhook page. */
    verifyToken: (process.env.WHATSAPP_VERIFY_TOKEN ?? '').trim(),
    ttlSeconds: 10 * 60,
  },
  sms: {
    provider: (process.env.SMS_PROVIDER ?? 'console').trim().toLowerCase() as 'console' | 'msg91' | 'fast2sms',
    /** StartMessaging (no DLT registration needed). Setting the key makes this API send the sign-in codes itself. */
    startMessagingKey: (process.env.STARTMESSAGING_API_KEY ?? '').trim(),
    /** Overridable for tests (local stub). */
    startMessagingUrl: (process.env.STARTMESSAGING_URL ?? 'https://api.startmessaging.com').trim().replace(/\/$/, ''),
    msg91AuthKey: process.env.MSG91_AUTH_KEY ?? '',
    msg91TemplateId: process.env.MSG91_OTP_TEMPLATE_ID ?? '',
    /** Fast2SMS DLT route: API key, DLT sender ID (e.g. GDSKRT) and the DLT Manager message ID of the OTP template. */
    fast2smsApiKey: (process.env.FAST2SMS_API_KEY ?? '').trim(),
    fast2smsSenderId: (process.env.FAST2SMS_SENDER_ID ?? '').trim(),
    fast2smsMessageId: (process.env.FAST2SMS_OTP_MESSAGE_ID ?? '').trim(),
    /** Overridable for tests (local stub). */
    fast2smsUrl: (process.env.FAST2SMS_URL ?? 'https://www.fast2sms.com/dev/bulkV2').trim(),
  },
  uploads: {
    /** disk, or database for hosts whose disk is wiped on restart. Render sets RENDER=true. */
    store: ((process.env.UPLOAD_STORE ?? '').trim().toLowerCase() || (process.env.RENDER ? 'database' : 'disk')) === 'database' ? ('database' as const) : ('disk' as const),
    /** Most space uploads may take in the database (Neon's free plan has 512 MB for everything). */
    dbMaxBytes: Number(process.env.UPLOAD_DB_MAX_MB ?? 300) * 1024 * 1024,
    dir: process.env.UPLOAD_DIR ?? 'uploads',
    maxBytes: Number(process.env.UPLOAD_MAX_MB ?? 8) * 1024 * 1024,
  },
  /**
   * Government record checks (vehicle RC / driving licence). "none" = not configured: every check
   * goes to manual review. Provider secrets are read here only and never sent to an app.
   */
  verification: {
    provider: (process.env.VERIFICATION_PROVIDER ?? 'none').trim().toLowerCase(),
    maxChecksPerDay: Number(process.env.VERIFICATION_MAX_CHECKS_PER_DAY ?? 10),
    sessionTtlMinutes: 15,
    /** Approve clean DigiLocker matches without an admin (rules: verification/auto-approve.ts). */
    autoApprove: process.env.VERIFICATION_AUTO_APPROVE !== 'false',
    digilocker: {
      baseUrl: (process.env.DIGILOCKER_BASE_URL ?? 'https://api.digitallocker.gov.in/public').replace(/\/+$/, ''),
      clientId: process.env.DIGILOCKER_CLIENT_ID ?? '',
      clientSecret: process.env.DIGILOCKER_CLIENT_SECRET ?? '',
      /** Must exactly match the redirect URI registered on the DigiLocker partner portal (https, points at this API). */
      redirectUri: process.env.DIGILOCKER_REDIRECT_URI ?? '',
      /** Where the browser goes after the callback, e.g. goodskart://verification-done. Empty = a plain "return to the app" page. */
      appReturnUrl: process.env.DIGILOCKER_APP_RETURN_URL ?? '',
    },
  },
  /**
   * Maps (Day 5B). MAPS_PROVIDER=google needs GOOGLE_MAPS_SERVER_KEY with the Routes API enabled.
   * Anything else, or an empty key, means "not configured": distances are straight line x1.3 and ETAs use
   * ASSUMED_TRUCK_SPEED_KMPH, and every screen labels them as estimates.
   */
  maps: {
    provider: ((process.env.MAPS_PROVIDER ?? 'none').trim().toLowerCase() === 'google' && (process.env.GOOGLE_MAPS_SERVER_KEY ?? '').trim() ? 'google' : 'none') as 'google' | 'none',
    googleKey: (process.env.GOOGLE_MAPS_SERVER_KEY ?? '').trim(),
    /** Overridable for tests (local stub). */
    googleRoutesUrl: (process.env.GOOGLE_ROUTES_URL ?? 'https://routes.googleapis.com/directions/v2:computeRoutes').trim(),
    /** Places API (New) and Geocoding API base URLs, overridable for tests. */
    googlePlacesUrl: (process.env.GOOGLE_PLACES_URL ?? 'https://places.googleapis.com/v1').trim().replace(/\/$/, ''),
    /** Ola Maps (free tier, made for India): address search and map-tap addresses when Google is not set up. */
    olaKey: (process.env.OLA_MAPS_API_KEY ?? '').trim(),
    olaUrl: (process.env.OLA_MAPS_URL ?? 'https://api.olamaps.io').trim().replace(/\/$/, ''),
    /** Free address search when Google is not set up: photon (OpenStreetMap, no key) or none (built-in city list only). */
    freeGeocoder: ((process.env.FREE_GEOCODER ?? 'photon').trim().toLowerCase() === 'photon' ? 'photon' : 'none') as 'photon' | 'none',
    photonUrl: (process.env.PHOTON_URL ?? 'https://photon.komoot.io').trim().replace(/\/$/, ''),
    /**
     * Free road routes when Google is not set up (road line on the map + road km/ETA): Ola Maps Directions when
     * OLA_MAPS_API_KEY is set, else OSRM (OpenStreetMap). FREE_ROUTING=off turns it off (straight-line estimates).
     * The public OSRM server is a shared demo (about 1 request a second): set OSRM_URL to your own server if traffic grows.
     */
    freeRouting: (process.env.FREE_ROUTING ?? 'on').trim().toLowerCase() !== 'off',
    osrmUrl: (process.env.OSRM_URL ?? 'https://router.project-osrm.org').trim().replace(/\/$/, ''),
    googleGeocodeUrl: (process.env.GOOGLE_GEOCODE_URL ?? 'https://maps.googleapis.com/maps/api/geocode/json').trim(),
    /** Per signed-in user, per minute: address searches + route requests (protects the Google bill). */
    userRequestsPerMinute: Number(process.env.MAPS_USER_REQUESTS_PER_MINUTE ?? 60),
    /** Live ETA is re-asked from Google at most this often per trip (cost control). */
    etaRefreshSeconds: Number(process.env.MAPS_ETA_REFRESH_SECONDS ?? 120),
  },
  tracking: {
    /** Fixes closer together than this are stored but not re-broadcast. */
    minIntervalSeconds: Number(process.env.TRACKING_MIN_INTERVAL_SECONDS ?? 5),
  },
  /**
   * Razorpay (Day 5B). Empty keys = payments switched off ("not configured" in the apps).
   * Test keys start with rzp_test_. Live keys are refused unless PAYMENTS_ALLOW_LIVE=true.
   */
  razorpay: {
    keyId: (process.env.RAZORPAY_KEY_ID ?? '').trim(),
    keySecret: (process.env.RAZORPAY_KEY_SECRET ?? '').trim(),
    webhookSecret: (process.env.RAZORPAY_WEBHOOK_SECRET ?? '').trim(),
    apiBase: (process.env.RAZORPAY_API_BASE ?? 'https://api.razorpay.com').replace(/\/+$/, ''),
    allowLive: process.env.PAYMENTS_ALLOW_LIVE === 'true',
  },
  /** Public URL of this API (e.g. https://api.goodskart.in/api/v1). Used for the hosted checkout link; empty = taken from the request. */
  publicApiUrl: (process.env.PUBLIC_API_URL ?? '').replace(/\/+$/, ''),
  /** The website drivers and suppliers use (e.g. https://goodskart.in). Allowed as a payment return address and CORS origin. */
  websiteUrl,
  /** Where the hosted checkout sends the phone back to after paying (phone app). The website passes its own page. */
  appReturnUrl: (process.env.PAYMENTS_APP_RETURN_URL ?? 'goodskart://payment-done').trim(),
};

export function phoneLoginMethod(): PhoneLoginMethod {
  const { number, appSecret, verifyToken } = config.whatsapp;
  if (config.phoneLogin === 'whatsapp' && number && appSecret && verifyToken) return 'whatsapp';
  return config.sms.startMessagingKey && config.phoneLogin !== 'firebase' ? 'otp' : 'sms';
}
