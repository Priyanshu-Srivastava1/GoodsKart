import type {
  AppRole,
  Availability,
  BookingStatus,
  FareMethod,
  PaymentStatus,
  RefundStatus,
  TripStage,
  InviteStatus,
  LoadStatus,
  QuoteKind,
  QuoteStatus,
  DocumentType,
  KycStatus,
  NotificationType,
  RegistryCheck,
  RoleName,
  TruckType,
  UserRole,
  VerificationAction,
  VerificationKind,
  VerificationStatus,
} from './enums';

/** ISO-8601 timestamp string as sent over the wire. */
export type ISODateString = string;

/** Money is always integer paise on the wire (₹1 = 100 paise) to avoid float errors. */
export type Paise = number;

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface Place extends GeoPoint {
  address: string;
  city: string;
  state: string;
  pincode?: string;
}

export interface User {
  id: string;
  phone: string | null;
  name: string | null;
  email: string | null;
  /** Every role granted to the account. */
  roles: RoleName[];
  /** The app persona (DRIVER or SUPPLIER), or ADMIN for staff. Null until the user picks one. */
  role: UserRole | null;
  /** KYC of the persona's profile; NOT_STARTED until onboarding is submitted. */
  kycStatus: KycStatus;
  /** Is there anything for the team to check? SUBMITTED without it means we are waiting for the user, not the other way round. */
  hasProof: boolean;
  /** False for accounts that have only ever signed in with an SMS code. */
  hasPassword: boolean;
  /** A Google account is connected and can open this account. */
  hasGoogle: boolean;
  avatarUrl: string | null;
  createdAt: ISODateString;
}

export interface Vehicle {
  id: string;
  registrationNumber: string;
  truckType: TruckType;
  capacityTonnes: number;
  make: string | null;
  model: string | null;
  manufactureYear: number | null;
  isPrimary: boolean;
  status: VerificationStatus;
  /** Signed, short-lived URL path (prefix with the API base URL). Null until the driver adds a photo. */
  photoUrl: string | null;
  /** Admin's reason when status is REJECTED. */
  reviewNote: string | null;
  reviewedAt: ISODateString | null;
  /** Government record check. MATCHED never approves the truck by itself: an admin still decides. */
  registryCheck: RegistryCheck;
  registrySource: string | null;
  registryCheckedAt: ISODateString | null;
  registryDetails: VehicleRegistryDetails | null;
  createdAt: ISODateString;
}

/**
 * The only vehicle fields we keep from an authorised source. Null = the source did not return it
 * (never guessed). Dates are YYYY-MM-DD.
 */
export interface VehicleRegistryDetails {
  registrationNumber: string;
  registrationDate: string | null;
  vehicleClass: string | null;
  vehicleCategory: string | null;
  manufacturer: string | null;
  model: string | null;
  fuelType: string | null;
  registrationStatus: string | null;
  insuranceValidUpto: string | null;
  fitnessValidUpto: string | null;
  permitType: string | null;
  permitValidUpto: string | null;
  /** True when the full owner name is the account name. Needed for automatic approval; the name itself is never kept. */
  fullNameMatches: boolean | null;
}

/** The only driving-licence fields we keep. No name, date of birth, address or photo. */
export interface LicenceRegistryDetails {
  licenceNumber: string;
  status: string | null;
  issueDate: string | null;
  validFrom: string | null;
  /** Non-transport validity. */
  validUpto: string | null;
  /** Transport (commercial) validity, when the source gives it separately. */
  transportValidUpto: string | null;
  /** e.g. [{ code: 'HGMV', description: 'Heavy Goods Motor Vehicle' }] */
  classes: { code: string; description: string | null }[];
  issuingAuthority: string | null;
  /** True/false when the source's holder name was compared with the account name; null if not compared. */
  nameMatches: boolean | null;
  /** Stricter than nameMatches: first name alone is not enough. Needed for automatic approval. */
  fullNameMatches: boolean | null;
}

/** GET /verification/config: what the app may offer. Never contains secrets. */
export interface VerificationConfig {
  /** "none" until an authorised provider is configured on the server. */
  provider: string;
  /** Shown to the driver, e.g. "DigiLocker". Null when not configured. */
  providerLabel: string | null;
  configured: boolean;
  /** direct = the server calls the provider; redirect = the driver signs in on the provider's site (DigiLocker). */
  mode: 'direct' | 'redirect' | null;
  supports: VerificationKind[];
  consentVersion: string;
  /** True when clean matches are approved without an admin. */
  autoApprove: boolean;
}

export interface VerificationLogEntry {
  id: string;
  kind: VerificationKind;
  action: VerificationAction;
  subject: string;
  provider: string | null;
  result: RegistryCheck | null;
  detail: string | null;
  fields: string[];
  actorName: string | null;
  createdAt: ISODateString;
}

/** POST /me/vehicles/:id/verify and POST /me/licence/verify */
export interface VerificationStartResult {
  /** UNAVAILABLE when no provider is configured: upload the document for manual review. */
  result: RegistryCheck | 'REDIRECT';
  message: string;
  /** Present for redirect providers: open in the browser, then poll the session. */
  redirectUrl?: string;
  sessionId?: string;
  vehicle?: Vehicle;
  licence?: DriverLicenceStatus;
}

/** GET /verification/sessions/:id */
export interface VerificationSessionStatus {
  id: string;
  kind: VerificationKind;
  done: boolean;
  result: RegistryCheck | null;
  message: string | null;
}

/** GET /me/licence: the driver's licence, its record check and documents. */
export interface DriverLicenceStatus {
  licenceNumber: string;
  licenceExpiry: string | null;
  registryCheck: RegistryCheck;
  registrySource: string | null;
  registryCheckedAt: ISODateString | null;
  registryDetails: LicenceRegistryDetails | null;
  documents: DocumentRecord[];
}

/** Admin verification queue row. */
export interface AdminVehicleReviewRow {
  vehicle: Vehicle;
  driver: { userId: string; name: string; phone: string; kycStatus: KycStatus; licenceNumber: string; dlRegistryCheck: RegistryCheck };
  rcDocuments: DocumentRecord[];
  lastCheck: VerificationLogEntry | null;
  /** Why a truck with a shared record was not approved automatically. Empty when that does not apply. */
  autoReasons: string[];
}

/** POST /admin/vehicles/approve */
export interface BulkApproveResult {
  approved: number;
  skipped: { registrationNumber: string; reason: string }[];
}

export interface AdminDocumentReviewRow {
  document: DocumentRecord;
  owner: { userId: string; name: string; phone: string | null; role: 'DRIVER' | 'SUPPLIER' | null };
  vehicleNumber: string | null;
  reviewerName: string | null;
}

export interface AdminVerificationLogRow extends VerificationLogEntry {
  user: { id: string; name: string; phone: string | null };
}

export interface Address {
  id: string;
  label: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  pincode: string;
  location: GeoPoint | null;
  isDefault: boolean;
  createdAt: ISODateString;
}

export interface DocumentRecord {
  id: string;
  type: DocumentType;
  number: string | null;
  vehicleId: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  status: VerificationStatus;
  reviewNote: string | null;
  reviewedAt: ISODateString | null;
  createdAt: ISODateString;
}

export interface DriverProfile {
  id: string;
  userId: string;
  name: string;
  phone: string;
  licenseNumber: string;
  licenseExpiry: string | null;
  city: string;
  state: string;
  kycStatus: KycStatus;
  /** A driving licence is uploaded (and not rejected) or shared from DigiLocker. */
  hasProof: boolean;
  kycNote: string | null;
  isOnline: boolean;
  rating: number | null;
  completedTrips: number;
  primaryVehicle: Vehicle | null;
  vehicleCount: number;
  createdAt: ISODateString;
}

export interface SupplierProfile {
  id: string;
  userId: string;
  businessName: string;
  contactName: string;
  phone: string;
  gstin: string | null;
  goodsCategory: string;
  /** From the default address; empty until one is added. */
  city: string;
  state: string;
  kycStatus: KycStatus;
  /** A GSTIN is given, or a document is uploaded (and not rejected). */
  hasProof: boolean;
  kycNote: string | null;
  totalBookings: number;
  createdAt: ISODateString;
}

/** GET /me: the signed-in account with its persona profile. */
export interface Me extends User {
  supplierProfile: SupplierProfile | null;
  driverProfile: DriverProfile | null;
}

export interface Booking {
  id: string;
  /** Human-friendly reference, e.g. GK-10421 */
  code: string;
  supplierId: string;
  supplierName: string;
  driverId: string | null;
  driverName: string | null;
  pickup: Place;
  drop: Place;
  goodsType: string;
  weightTonnes: number;
  truckType: TruckType;
  distanceKm: number;
  fare: Paise;
  status: BookingStatus;
  pickupAt: ISODateString;
  createdAt: ISODateString;
  /** The marketplace load this booking came from (null for older bookings). */
  loadId: string | null;
  vehicleNumber: string | null;
  /** Shown to the other party once the booking is confirmed. */
  supplierPhone: string | null;
  driverPhone: string | null;
  /** Driver trip flow (Day 5B). */
  tripStage: TripStage;
  /** Latest online payment for this booking that did not fail; null = not paid online. */
  paymentStatus: PaymentStatus | null;
  /** How the driver was paid directly, once they confirmed the money arrived; null = not confirmed. */
  fareReceived: FareMethod | null;
}

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  read: boolean;
  createdAt: ISODateString;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ApiErrorBody {
  statusCode: number;
  message: string;
  code?: string;
  /** Extra facts for the app's own wording, e.g. { km: 14 } with TRUCK_FAR. */
  details?: Record<string, number>;
}

/* ---------- Auth ---------- */

export interface OtpRequestResponse {
  /** Seconds until a new OTP may be requested. */
  retryAfterSeconds: number;
  /** Seconds the code stays valid. */
  expiresInSeconds: number;
  /** Development only (OTP_DEV_LOG=true, never in production): the code itself, so it can be shown on screen. */
  devCode?: string;
}

/**
 * How a mobile number is proven at sign-in. whatsapp: the person sends us a message. otp: our API sends and checks an SMS
 * code. sms: Firebase sends and checks it, from the app.
 */
export type PhoneLoginMethod = 'whatsapp' | 'otp' | 'sms';

export interface WhatsappLoginStart {
  /** Kept by this browser only; exchanges the confirmed number for a session. */
  secret: string;
  /** Must be inside the WhatsApp message, e.g. GK-7KQ2M9XF. */
  code: string;
  /** Our WhatsApp number with country code, digits only. */
  number: string;
  expiresInSeconds: number;
}

export type WhatsappLoginResult =
  | { status: 'waiting' | 'wrong_number' | 'hidden_number' }
  | { status: 'done'; session: AuthSession };

export interface TokenPair {
  accessToken: string;
  accessTokenExpiresAt: ISODateString;
  refreshToken: string;
  refreshTokenExpiresAt: ISODateString;
}

export interface AuthSession extends TokenPair {
  user: User;
  /** True until the user has chosen a role and submitted onboarding. */
  needsOnboarding: boolean;
}

export interface SelectRoleRequest {
  role: AppRole;
}

/* ---------- Dashboards ---------- */

export interface SupplierHomeSummary {
  activeBookings: number;
  deliveredThisMonth: number;
  spendThisMonth: Paise;
  openLoads: number;
  /** Pending driver offers across the supplier's open loads. */
  newOffers: number;
  recentLoads: Load[];
  recentBookings: Booking[];
}

export interface DriverHomeSummary {
  isOnline: boolean;
  kycVerified: boolean;
  availability: DriverAvailability;
  earnings: DriverEarnings;
  completedTrips: number;
  rating: number | null;
  vehicles: Vehicle[];
  preferredRoutes: PreferredRoute[];
  activeTrips: Booking[];
  /** Direct requests from suppliers who picked this driver's truck in search. */
  loadRequests: LoadInvite[];
  /** Open loads near the driver (PostGIS) or on their preferred routes. */
  nearbyLoads: LoadForDriver[];
}

export interface AdminOverviewStats {
  totalBookings: number;
  activeTrips: number;
  onlineDrivers: number;
  totalDrivers: number;
  totalSuppliers: number;
  pendingKyc: number;
  pendingDocuments: number;
  /** Trucks waiting for an admin decision. */
  pendingVehicles: number;
  gmvThisMonth: Paise;
  openLoads: number;
  pendingOffers: number;
}

/** GET /admin/users/:id */
export interface AdminUserDetail {
  user: User;
  supplierProfile: SupplierProfile | null;
  driverProfile: DriverProfile | null;
  vehicles: Vehicle[];
  addresses: Address[];
  documents: DocumentRecord[];
  /** Driver only: licence record check. */
  licence: DriverLicenceStatus | null;
  /** Newest first, last 50. */
  verificationHistory: VerificationLogEntry[];
}

// ---------------------------------------------------------------- Marketplace (Day 3)

export interface Dimensions {
  lengthFt: number;
  widthFt: number;
  heightFt: number;
}

export interface MediaFile {
  id: string;
  /** Signed, short-lived URL path (prefix with the API base URL). */
  url: string;
  fileName: string;
}

export interface LoadSupplierInfo {
  id: string;
  businessName: string;
  contactName: string;
  city: string;
  state: string;
  verified: boolean;
  loadsPosted: number;
  memberSince: ISODateString;
}

/** Goods posted by a supplier, waiting for a truck. */
export interface Load {
  id: string;
  /** e.g. GK-L10421 */
  code: string;
  status: LoadStatus;
  pickup: Place;
  drop: Place;
  /** YYYY-MM-DD */
  pickupDate: string;
  goodsCategory: string;
  goodsDescription: string | null;
  weightTonnes: number;
  dimensions: Dimensions | null;
  /** Required truck type; null = any type with enough capacity. */
  truckType: TruckType | null;
  minCapacityTonnes: number;
  loadingInstructions: string | null;
  unloadingInstructions: string | null;
  distanceKm: number;
  /** The supplier's freight offer. */
  offer: Paise;
  /** Market estimate for this distance and truck type. */
  estimatedFreight: Paise;
  photos: MediaFile[];
  supplier: LoadSupplierInfo;
  quoteCount: number;
  createdAt: ISODateString;
}

export interface QuoteDriverInfo {
  id: string;
  name: string;
  rating: number | null;
  completedTrips: number;
  verified: boolean;
}

export interface QuoteVehicleInfo {
  id: string;
  registrationNumber: string;
  truckType: TruckType;
  capacityTonnes: number;
  photoUrl: string | null;
}

export interface LoadQuote {
  id: string;
  loadId: string;
  kind: QuoteKind;
  amount: Paise;
  message: string | null;
  status: QuoteStatus;
  driver: QuoteDriverInfo;
  vehicle: QuoteVehicleInfo;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/** A supplier asked a specific truck to take a load (from truck search). */
export interface LoadInvite {
  id: string;
  loadId: string;
  status: InviteStatus;
  driver: QuoteDriverInfo;
  vehicle: QuoteVehicleInfo;
  load: Load | null;
  createdAt: ISODateString;
}

/** A load as a driver sees it in the marketplace. */
export interface LoadForDriver extends Load {
  /** Road estimate from the driver's current location to the pickup. */
  distanceFromYouKm: number | null;
  saved: boolean;
  myQuote: LoadQuote | null;
  invite: LoadInvite | null;
  /** Matches one of the driver's preferred routes. */
  onPreferredRoute: boolean;
}

/** A load as its supplier sees it: with every offer received. */
export interface SupplierLoadDetail extends Load {
  quotes: LoadQuote[];
  invites: LoadInvite[];
  booking: Booking | null;
}

export interface TruckSearchResult {
  vehicleId: string;
  registrationNumber: string;
  truckType: TruckType;
  capacityTonnes: number;
  make: string | null;
  model: string | null;
  photoUrl: string | null;
  driver: QuoteDriverInfo;
  availability: Availability;
  availableFrom: string | null;
  currentCity: string;
  currentState: string;
  /** Road estimate from the search location to the truck. */
  distanceKm: number | null;
  /** Driver's rate, or the market rate for the truck type. */
  ratePerKm: Paise;
  /** For the searched trip when a drop city is given, else null. */
  estimatedFreight: Paise | null;
  preferredRoutes: string[];
  /** City centre of currentCity, for the map. Never the driver's exact GPS position. */
  approxLocation: GeoPoint | null;
}

export interface DriverAvailability {
  isOnline: boolean;
  onTrip: boolean;
  currentCity: string | null;
  currentState: string | null;
  /** YYYY-MM-DD: when the driver is free next (null = now). */
  availableFrom: string | null;
  /** Driver's own rate in paise/km; null = market rate. */
  ratePerKm: Paise | null;
}

export interface PreferredRoute {
  id: string;
  fromCity: string;
  fromState: string;
  toCity: string;
  toState: string;
}

export interface DriverEarnings {
  today: Paise;
  thisWeek: Paise;
  thisMonth: Paise;
  total: Paise;
  tripsThisMonth: number;
}

/** GET /bookings/:id/track: only what the tracking screen needs. */
export interface TrackInfo {
  bookingId: string;
  code: string;
  status: BookingStatus;
  /** Driver trip flow (Day 5B). */
  stage: TripStage;
  pickup: Place;
  drop: Place;
  /**
   * Last position the driver's phone sent for this trip. Only while tracking is live
   * (trip started and not completed); null before the trip starts and after it ends.
   */
  truck: { lat: number; lng: number; /** Null when no big city is within 30 km. */ nearCity: string | null; updatedAt: ISODateString | null; heading: number | null; speedKmph: number | null; accuracyM: number | null } | null;
  /** TO_PICKUP before the goods are loaded, TO_DROP after. */
  phase: 'TO_PICKUP' | 'TO_DROP' | 'DONE';
  /** Road distance from the truck to the next stop (pickup or drop). */
  distanceLeftKm: number | null;
  /** Minutes to the next stop. */
  etaMinutes: number | null;
  /** google = Google Routes (car traffic, trucks are usually slower); road = free road route; estimate = straight line x1.3 at an assumed speed. */
  etaSource: RouteSource | null;
  /** Pickup → drop road route. */
  route: TripRoute;
  /** Road line from the truck to the next stop (pickup or drop), encoded like `route.polyline`. Null = draw a straight line. */
  legPolyline: string | null;
  /**
   * When the truck should reach the next stop (now + etaMinutes when this was worked out), so screens can count
   * down between updates. Null when there is no ETA.
   */
  etaAt: ISODateString | null;
  driver: { name: string | null; phone: string | null; vehicleNumber: string | null; truckType: TruckType | null };
  /** Shown to the driver (Call supplier). */
  supplier: { name: string; phone: string | null };
  tracking: {
    /** True while the driver's phone is expected to send its location. */
    live: boolean;
    startedAt: ISODateString | null;
    endedAt: ISODateString | null;
  };
  timeline: { startedAt: ISODateString | null; loadedAt: ISODateString | null; deliveryStartedAt: ISODateString | null; deliveredAt: ISODateString | null };
}

/** google = Google Routes; road = free road route (Ola Maps or OpenStreetMap/OSRM, no live traffic); estimate = straight line x1.3. */
export type RouteSource = 'google' | 'road' | 'estimate';

export interface TripRoute {
  distanceKm: number;
  durationMinutes: number;
  /** Google encoded polyline; null when the maps provider is not configured (draw a straight line and say so). */
  polyline: string | null;
  source: RouteSource;
}

/** What the apps need to know about maps on the server. Keys never leave the server. */
export interface MapsConfig {
  provider: 'google' | 'none';
  /** True when road routes and ETAs come from the provider. */
  routing: boolean;
  /** Address search (Places API) and map-tap addresses (Geocoding API) run on the server key. */
  places: boolean;
}

// ---------------------------------------------------------------- maps module (Google Maps, Ola-style screens)

/** One row in the address search list. `cities` = GoodsKart's built-in city list (used when Google is not set up). */
export interface PlaceSuggestion {
  id: string;
  main: string;
  secondary: string;
  /** Without Google or Ola: places = our own list of towns, villages and PIN codes; osm = OpenStreetMap (Photon). */
  source: 'google' | 'ola' | 'places' | 'osm' | 'cities';
  /** The suggestion's point when the search service sends it (Ola): used if the place details lookup fails. */
  lat?: number;
  lng?: number;
}

/** A chosen place: from search, from a map tap, or from GPS. */
export interface PlaceResult extends GeoPoint {
  address: string;
  city: string;
  state: string;
  pincode: string | null;
  /** google = Places/Geocoding; cities = built-in city list (city centre or the nearest listed city). */
  source: 'google' | 'ola' | 'places' | 'osm' | 'cities';
  /** True when city/address is only the nearest listed city (no Google address lookup). */
  approximate: boolean;
}

export interface RouteOption {
  distanceKm: number;
  /** Traffic-aware when `trafficAware`, else typical. */
  durationMinutes: number;
  /** Without traffic (Google `staticDuration`), when known. */
  staticDurationMinutes: number | null;
  polyline: string | null;
  /** Google's route label, e.g. "via NH48". */
  label: string | null;
  /** Toll estimate from Google (non-commercial vehicle price), when Google returns one for this route. */
  tolls: { amount: Paise; currency: string } | null;
  trafficAware: boolean;
}

/** POST /maps/route. `source: estimate` = straight line x1.3 at the assumed truck speed (no Google key). */
export interface RoutePlan {
  source: RouteSource;
  routes: RouteOption[];
}

export interface ReturnLoad extends LoadForDriver {
  /** Straight-line km from the return corridor to the pickup. */
  offRouteKm: number;
  /** Extra road km (estimate) compared with driving straight back. */
  detourKm: number;
}

/** GET /loads/return: open loads along the driver's way back. */
export interface ReturnLoadsResult {
  from: GeoPoint & { label: string };
  to: GeoPoint & { label: string };
  corridorKm: number;
  /** google = the road route back; estimate = straight line (no Google key). */
  corridor: { polyline: string | null; source: RouteSource; distanceKm: number };
  items: ReturnLoad[];
}

/** Live tracking over Socket.IO (namespace /tracking). */
export interface TrackingLocationInput {
  bookingId: string;
  lat: number;
  lng: number;
  accuracyM?: number | null;
  heading?: number | null;
  speedKmph?: number | null;
  /** When the phone took the fix (ISO). */
  at?: ISODateString;
}

export type TrackingAck = { ok: true; track?: TrackInfo } | { ok: false; code: string; message: string };

// ---------------------------------------------------------------- payments (Day 5B)

export interface PaymentsConfig {
  /** False until RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are set on the server. */
  enabled: boolean;
  mode: 'test' | 'live' | null;
  /** Webhook secret set, so Razorpay can confirm payments even if the app closes. */
  webhook: boolean;
}

export interface RefundRecord {
  id: string;
  razorpayRefundId: string | null;
  amount: Paise;
  status: RefundStatus;
  reason: string | null;
  createdAt: ISODateString;
  processedAt: ISODateString | null;
}

export interface PaymentRecord {
  id: string;
  bookingId: string;
  bookingCode: string;
  bookingStatus: BookingStatus;
  route: string;
  supplierName: string;
  amount: Paise;
  refunded: Paise;
  currency: string;
  status: PaymentStatus;
  mode: string;
  method: string | null;
  razorpayOrderId: string;
  razorpayPaymentId: string | null;
  errorDescription: string | null;
  signatureVerified: boolean;
  createdAt: ISODateString;
  capturedAt: ISODateString | null;
  refunds: RefundRecord[];
}

/** Payment state of one booking, for the supplier. */
export interface BookingPaymentState {
  bookingId: string;
  amount: Paise;
  /** PAID = captured (or authorised, waiting for capture), net of refunds. */
  state: 'NOT_CONFIGURED' | 'UNPAID' | 'PENDING' | 'PAID' | 'REFUNDED' | 'PARTIALLY_REFUNDED' | 'NOT_PAYABLE';
  canPay: boolean;
  latest: PaymentRecord | null;
  config: PaymentsConfig;
}

export interface CheckoutStart {
  paymentId: string;
  orderId: string;
  amount: Paise;
  /** Opens GoodsKart's hosted Razorpay Checkout page (short-lived link). */
  checkoutUrl: string;
}

export interface AdminPaymentEventRow {
  id: string;
  event: string;
  razorpayPaymentId: string | null;
  razorpayOrderId: string | null;
  bookingCode: string | null;
  outcome: string;
  receivedAt: ISODateString;
}

// ---------------------------------------------------------------- fare paid straight to the driver (UPI QR or cash)

/** GET /bookings/:id/fare, for the supplier and the driver of that booking. */
export interface FarePayment {
  bookingId: string;
  amount: Paise;
  /**
   * NOT_DUE = goods not on the way yet. CUSTOMER_PAID = the customer says they paid, the driver has not confirmed.
   * RECEIVED = the driver confirmed. PAID_ONLINE = paid through the online gateway instead.
   */
  state: 'NOT_PAYABLE' | 'NOT_DUE' | 'DUE' | 'CUSTOMER_PAID' | 'RECEIVED' | 'PAID_ONLINE';
  /** The customer's choice, or how the driver was paid once received. */
  method: FareMethod | null;
  driverHasUpi: boolean;
  /** The driver's UPI ID and the text for the QR. The customer gets it only while the fare is due. */
  upi: { id: string; name: string | null; link: string } | null;
  receivedAt: ISODateString | null;
}

/** GET/PUT /me/driver/upi */
export interface DriverUpi {
  upiId: string | null;
}
