import { z } from 'zod';
import { BookingStatus, DocumentType, FareMethod, KycStatus, LoadStatus, RegistryCheck, truckFits, TruckType, VerificationAction, VerificationKind, VerificationStatus } from '@goodskart/shared-types';

/** Indian mobile: 10 digits starting 6-9, optional +91 / 0 prefix and spaces. Normalises to 10 digits. */
export const indianPhoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, '').replace(/^(\+91|91|0)(?=\d{10}$)/, ''))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'));

export const otpSchema = z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code');

/** GSTIN: 2-digit state code + PAN + entity + Z + checksum */
export const gstinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Enter a valid 15-character GSTIN');

/** Vehicle registration, e.g. MH12AB1234, DL1LAA1234, 22BH1234AA (BH series) */
export const vehicleNumberSchema = z
  .string()
  .trim()
  .toUpperCase()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .pipe(
    z
      .string()
      .regex(
        /^([A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}|\d{2}BH\d{4}[A-Z]{1,2})$/,
        'Enter a valid registration number, e.g. MH12AB1234',
      ),
  );

/** Driving licence: state code + RTO + year + serial, e.g. MH1220110012345 */
export const drivingLicenceSchema = z
  .string()
  .trim()
  .toUpperCase()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^[A-Z]{2}\d{2}\d{4}\d{7}$/, 'Enter a valid 15-character licence number'));

/** UPI ID, e.g. 9876543210@ybl. The part after @ has no dot, which also catches e-mail addresses. */
export const upiIdSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{2,64}@[a-z][a-z0-9]{1,30}$/, 'Enter a valid UPI ID, e.g. 9876543210@ybl');

export const pincodeSchema = z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit PIN code');

/** A password someone picks for their own account. Length matters most; only the most guessable choices are refused. */
export const newPasswordSchema = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(100, 'Use at most 100 characters')
  .refine((v) => !/^(.)\1*$/.test(v) && !/^(0?123456789?0?|password\d*|qwerty\d*)$/i.test(v), 'This password is too easy to guess');
const notThePhone = (v: { phone: string; password: string }) => !v.password.replace(/\D/g, '').endsWith(v.phone);
const passwordIsPhone = { message: 'Do not use your mobile number as the password', path: ['password'] };

export const passwordSignUpSchema = z
  .object({ name: z.string().trim().min(2, 'Enter your full name').max(80), phone: indianPhoneSchema, password: newPasswordSchema })
  .refine(notThePhone, passwordIsPhone);
export const passwordSignInSchema = z.object({ phone: indianPhoneSchema, password: z.string().min(1, 'Enter your password').max(100) });
/** `currentPassword` is needed once the account has a password. */
export const changePasswordSchema = z.object({ currentPassword: z.string().max(100).optional(), newPassword: newPasswordSchema });

export const requestOtpSchema = z.object({ phone: indianPhoneSchema });
export const firebaseTokenSchema = z.object({ idToken: z.string().min(1).max(16384) }).strict();
/** `newPassword` = "forgot password": whoever proves the number may choose a new password. */
export const firebasePhoneSchema = firebaseTokenSchema.extend({ newPassword: newPasswordSchema.optional() }).strict();
export const whatsappFinishSchema = z.object({ secret: z.string().min(20).max(200), newPassword: newPasswordSchema.optional() }).strict();
export const verifyOtpSchema = z.object({ phone: indianPhoneSchema, code: otpSchema, newPassword: newPasswordSchema.optional() });

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name').max(80),
  phone: indianPhoneSchema,
  email: z.union([z.literal(''), z.string().trim().email('Enter a valid email')]).optional(),
  acceptTerms: z.literal(true, { message: 'Please accept the terms to continue' }),
});

export const selectRoleSchema = z.object({ role: z.enum(['SUPPLIER', 'DRIVER']) });

const truckTypeEnum = z.enum(Object.values(TruckType) as [TruckType, ...TruckType[]]);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

export const updateMeSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter your full name').max(80).optional(),
    email: z.union([z.literal(''), z.string().trim().toLowerCase().email('Enter a valid email')]).optional(),
    /** Only for an account that has no number yet (Google sign-up). */
    phone: indianPhoneSchema.optional(),
  })
  .refine((v) => v.name !== undefined || v.email !== undefined || v.phone !== undefined, 'Nothing to update');

export const supplierProfileSchema = z.object({
  businessName: z.string().trim().min(2, 'Enter your business name').max(120),
  gstin: z.union([z.literal(''), gstinSchema]).optional(),
  goodsCategory: z.string().trim().min(2, 'Pick what you usually ship').max(40),
});

export const driverProfileSchema = z.object({
  licenseNumber: drivingLicenceSchema,
  licenseExpiry: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  baseCity: z.string().trim().min(2, 'Enter your base city').max(60),
  baseState: z.string().trim().min(2, 'Select your state').max(60),
});

export const vehicleSchema = z.object({
  registrationNumber: vehicleNumberSchema,
  truckType: truckTypeEnum,
  capacityTonnes: z.coerce.number().positive('Enter capacity in tonnes').max(60),
  make: optionalText(40),
  model: optionalText(40),
  manufactureYear: z.coerce.number().int().min(1980).max(2100).optional(),
  isPrimary: z.boolean().optional(),
});
export const vehicleUpdateSchema = vehicleSchema.partial();

export const addressSchema = z.object({
  label: z.string().trim().min(1, 'Give this address a name').max(40),
  line1: z.string().trim().min(3, 'Enter the street address').max(160),
  line2: optionalText(160),
  landmark: optionalText(80),
  city: z.string().trim().min(2, 'Enter the city').max(60),
  state: z.string().trim().min(2, 'Select the state').max(60),
  pincode: pincodeSchema,
  lat: z.coerce.number().min(6).max(38).optional(),
  lng: z.coerce.number().min(68).max(98).optional(),
  isDefault: z.boolean().optional(),
});
export const addressUpdateSchema = addressSchema.partial();

export const documentUploadSchema = z.object({
  type: z.enum(Object.values(DocumentType) as [DocumentType, ...DocumentType[]]),
  number: optionalText(40),
  vehicleId: z.string().uuid().optional().or(z.literal('').transform(() => undefined)),
});

/** Mobile supplier onboarding form = business profile + business address. */
export const supplierOnboardingSchema = supplierProfileSchema.extend({
  line1: z.string().trim().min(3, 'Enter your business address').max(160),
  city: z.string().trim().min(2, 'Enter your city'),
  state: z.string().trim().min(2, 'Select your state'),
  pincode: pincodeSchema,
});

/** Mobile driver onboarding form = licence + base + first vehicle. */
export const driverOnboardingSchema = driverProfileSchema.extend({
  registrationNumber: vehicleNumberSchema,
  truckType: truckTypeEnum,
  capacityTonnes: z.coerce.number().positive('Enter capacity in tonnes').max(60),
});

export const refreshSchema = z.object({ refreshToken: z.string().min(20).max(200) });

export const kycReviewSchema = z.object({
  status: z.enum(['VERIFIED', 'REJECTED']),
  note: optionalText(300),
});

/** A rejection always carries a reason: the driver sees it and it stays in the verification history. */
const reviewWithReason = z
  .object({
    status: z.enum(['APPROVED', 'REJECTED']),
    note: optionalText(300),
  })
  .refine((v) => v.status === 'APPROVED' || (v.note && v.note.length >= 3), { message: 'Give a reason for rejecting', path: ['note'] });

export const documentReviewSchema = reviewWithReason;
/** PATCH /admin/vehicles/:id */
export const vehicleReviewSchema = reviewWithReason;

/** POST /admin/vehicles/approve: several trucks in one go. */
export const bulkApproveSchema = z.object({ ids: z.array(z.uuid()).min(1).max(50) });

/** Body of POST /me/vehicles/:id/verify and POST /me/licence/verify. The driver must tick the consent. */
export const verificationConsentSchema = z.object({
  consent: z.literal(true, { message: 'Please agree to the check first' }),
  consentVersion: z.string().trim().min(1).max(40),
  lang: z.enum(['en', 'hi']).default('en'),
});

const recordDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((d) => new Date(`${d}T00:00:00Z`).toJSON()?.startsWith(d) ?? false, 'Enter a real date')
  .optional()
  .or(z.literal('').transform(() => undefined));
const manualResult = z.enum(['MATCHED', 'NOT_FOUND', 'MISMATCH']);
/** "Record matches" is a claim about a government record, so it needs what the record showed: the status and a date. */
const recordNotCopied = { message: 'Copy the status and at least one date from Parivahan, or choose another result', path: ['result'] };

/** POST /admin/vehicles/:id/record-check: what the admin saw on the Parivahan website for this truck. */
export const vehicleRecordCheckSchema = z.object({
  /** The number the admin looked up. Refused when the driver has changed it since. */
  registrationNumber: vehicleNumberSchema,
  result: manualResult,
  registrationStatus: optionalText(30),
  insuranceValidUpto: recordDate,
  fitnessValidUpto: recordDate,
  note: optionalText(200),
}).refine((v) => v.result !== 'MATCHED' || (v.registrationStatus && (v.insuranceValidUpto || v.fitnessValidUpto)), recordNotCopied);

/** POST /admin/users/:id/licence-check: what the admin saw on the Parivahan website for this licence. */
export const licenceRecordCheckSchema = z.object({
  licenceNumber: drivingLicenceSchema,
  result: manualResult,
  status: optionalText(30),
  validUpto: recordDate,
  transportValidUpto: recordDate,
  note: optionalText(200),
}).refine((v) => v.result !== 'MATCHED' || (v.status && (v.validUpto || v.transportValidUpto)), recordNotCopied);

/** PATCH /me/licence: driver corrects the licence number or expiry while it is not approved. */
export const licenceUpdateSchema = z.object({
  licenseNumber: drivingLicenceSchema.optional(),
  licenseExpiry: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
    .optional()
    .or(z.literal('').transform(() => undefined)),
});



export const driverStatusSchema = z.object({ isOnline: z.boolean() });

export const adminLoginSchema = z.object({
  email: z.string().trim().email('Enter a valid email'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
});

export const bookingListQuerySchema = listQuerySchema.extend({
  status: z.enum(Object.values(BookingStatus) as [BookingStatus, ...BookingStatus[]]).optional(),
});

export const peopleListQuerySchema = listQuerySchema.extend({
  kycStatus: z.enum(Object.values(KycStatus) as [KycStatus, ...KycStatus[]]).optional(),
});

export const adminVehicleQueueQuerySchema = listQuerySchema.extend({
  /** ready = has an RC upload or a shared record, so it can be decided; missing = waiting for the driver. */
  evidence: z.enum(['ready', 'missing']).optional(),
  status: z.enum(Object.values(VerificationStatus) as [VerificationStatus, ...VerificationStatus[]]).default('PENDING'),
});

export const adminDocumentQueueQuerySchema = listQuerySchema.extend({
  status: z.enum(Object.values(VerificationStatus) as [VerificationStatus, ...VerificationStatus[]]).default('REJECTED'),
  type: z.enum(Object.values(DocumentType) as [DocumentType, ...DocumentType[]]).optional(),
});

export const verificationLogQuerySchema = listQuerySchema.extend({
  kind: z.enum(Object.values(VerificationKind) as [VerificationKind, ...VerificationKind[]]).optional(),
  action: z.enum(Object.values(VerificationAction) as [VerificationAction, ...VerificationAction[]]).optional(),
  result: z.enum(Object.values(RegistryCheck) as [RegistryCheck, ...RegistryCheck[]]).optional(),
});

export type RequestOtpInput = z.infer<typeof requestOtpSchema>;
export type WhatsappFinishInput = z.infer<typeof whatsappFinishSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type FirebasePhoneInput = z.infer<typeof firebasePhoneSchema>;
export type PasswordSignUpInput = z.infer<typeof passwordSignUpSchema>;
export type PasswordSignInInput = z.infer<typeof passwordSignInSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type SelectRoleInput = z.infer<typeof selectRoleSchema>;
export type SupplierOnboardingInput = z.infer<typeof supplierOnboardingSchema>;
export type DriverOnboardingInput = z.infer<typeof driverOnboardingSchema>;
export type UpdateMeInput = z.infer<typeof updateMeSchema>;
export type SupplierProfileInput = z.infer<typeof supplierProfileSchema>;
export type DriverProfileInput = z.infer<typeof driverProfileSchema>;
export type VehicleInput = z.infer<typeof vehicleSchema>;
export type VehicleUpdateInput = z.infer<typeof vehicleUpdateSchema>;
export type AddressInput = z.infer<typeof addressSchema>;
export type AddressUpdateInput = z.infer<typeof addressUpdateSchema>;
export type DocumentUploadInput = z.infer<typeof documentUploadSchema>;
export type KycReviewInput = z.infer<typeof kycReviewSchema>;
export type DocumentReviewInput = z.infer<typeof documentReviewSchema>;
export type AdminLoginInput = z.infer<typeof adminLoginSchema>;
export type BookingListQuery = z.infer<typeof bookingListQuerySchema>;
export type PeopleListQuery = z.infer<typeof peopleListQuerySchema>;
export type BulkApproveInput = z.infer<typeof bulkApproveSchema>;
export type VehicleReviewInput = z.infer<typeof vehicleReviewSchema>;
export type VerificationConsentInput = z.infer<typeof verificationConsentSchema>;
export type LicenceUpdateInput = z.infer<typeof licenceUpdateSchema>;
export type VehicleRecordCheckInput = z.infer<typeof vehicleRecordCheckSchema>;
export type LicenceRecordCheckInput = z.infer<typeof licenceRecordCheckSchema>;
export type VehicleRecordCheckBody = z.input<typeof vehicleRecordCheckSchema>;
export type LicenceRecordCheckBody = z.input<typeof licenceRecordCheckSchema>;
export type AdminVehicleQueueQuery = z.infer<typeof adminVehicleQueueQuerySchema>;
export type AdminDocumentQueueQuery = z.infer<typeof adminDocumentQueueQuerySchema>;
export type VerificationLogQuery = z.infer<typeof verificationLogQuerySchema>;

/** Flatten a ZodError into { field: firstMessage } for forms. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_';
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

export { z };

// ---------------------------------------------------------------- Marketplace (Day 3)

/** Today's date in India (IST), YYYY-MM-DD. Pickup dates are compared against this. */
export function todayIST(now = Date.now()): string {
  return new Date(now + 5.5 * 3600_000).toISOString().slice(0, 10);
}
export function addDaysISO(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const isoDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), 'Not a real date');
const cityName = (what: string) => z.string().trim().min(2, `Choose the ${what} city`).max(60);
const stateName = (what: string) => z.string().trim().min(2, `Choose the ${what} state`).max(60);
const optionalNumber = (max: number, msg: string) =>
  z
    .union([z.literal(''), z.null(), z.coerce.number().positive(msg).max(max)])
    .optional()
    .transform((v) => (v === '' || v === null ? undefined : v));
const lat = z.coerce.number().min(6).max(38).optional();
const lng = z.coerce.number().min(68).max(98).optional();

/** POST /loads: flat so the same schema validates the mobile form and the API body. Money in whole rupees. */
export const postLoadSchema = z
  .object({
    pickupAddress: z.string().trim().min(3, 'Enter the pickup address').max(160),
    pickupCity: cityName('pickup'),
    pickupState: stateName('pickup'),
    pickupPincode: z.union([z.literal(''), pincodeSchema]).optional().transform((v) => v || undefined),
    pickupLat: lat,
    pickupLng: lng,
    dropAddress: z.string().trim().min(3, 'Enter the drop address').max(160),
    dropCity: cityName('drop'),
    dropState: stateName('drop'),
    dropPincode: z.union([z.literal(''), pincodeSchema]).optional().transform((v) => v || undefined),
    dropLat: lat,
    dropLng: lng,
    pickupDate: isoDate,
    goodsCategory: z.string().trim().min(2, 'Pick the goods category').max(40),
    goodsDescription: optionalText(200),
    weightTonnes: z.coerce.number({ message: 'Enter the weight' }).positive('Enter the weight in tonnes').max(60, 'Max 60 tonnes per truck'),
    lengthFt: optionalNumber(60, 'Length must be positive'),
    widthFt: optionalNumber(12, 'Width must be positive'),
    heightFt: optionalNumber(14, 'Height must be positive'),
    truckType: z.union([z.literal(''), truckTypeEnum]).optional().transform((v) => v || undefined),
    minCapacityTonnes: optionalNumber(60, 'Capacity must be positive'),
    loadingInstructions: optionalText(300),
    unloadingInstructions: optionalText(300),
    offerRupees: z.coerce.number({ message: 'Enter your freight offer' }).int('Whole rupees only').min(500, 'Offer at least ₹500').max(50_00_000),
  })
  .superRefine((v, ctx) => {
    const today = todayIST();
    if (v.pickupDate < today) ctx.addIssue({ code: 'custom', path: ['pickupDate'], message: 'Pickup date cannot be in the past' });
    if (v.pickupDate > addDaysISO(today, 90)) ctx.addIssue({ code: 'custom', path: ['pickupDate'], message: 'Pick a date within the next 90 days' });
    const same = v.pickupCity.toLowerCase() === v.dropCity.toLowerCase() && v.pickupAddress.toLowerCase() === v.dropAddress.toLowerCase();
    if (same) ctx.addIssue({ code: 'custom', path: ['dropAddress'], message: 'Drop must be different from pickup' });
    const dims = [v.lengthFt, v.widthFt, v.heightFt].filter((d) => d !== undefined).length;
    if (dims > 0 && dims < 3) ctx.addIssue({ code: 'custom', path: ['lengthFt'], message: 'Enter length, width and height, or leave all three empty' });
    if (v.minCapacityTonnes !== undefined && v.minCapacityTonnes < v.weightTonnes)
      ctx.addIssue({ code: 'custom', path: ['minCapacityTonnes'], message: 'Capacity must be at least the goods weight' });
    if (v.truckType && !truckFits(v.truckType, v.weightTonnes))
      ctx.addIssue({ code: 'custom', path: ['truckType'], message: 'This truck is too small for the weight. Pick a bigger one, or any truck.' });
  });

export const quoteSchema = z.object({
  amountRupees: z.coerce.number({ message: 'Enter your price' }).int('Whole rupees only').min(500, 'Quote at least ₹500').max(50_00_000),
  vehicleId: z.string().uuid().optional(),
  message: optionalText(200),
});
export const acceptLoadSchema = z.object({ vehicleId: z.string().uuid().optional() });

const loadSort = z.enum(['nearest', 'newest', 'pickup', 'offer']);
export const loadMarketQuerySchema = listQuerySchema.extend({
  pickupCity: z.string().trim().max(60).optional(),
  pickupState: z.string().trim().max(60).optional(),
  dropCity: z.string().trim().max(60).optional(),
  dropState: z.string().trim().max(60).optional(),
  truckType: truckTypeEnum.optional(),
  maxWeight: z.coerce.number().positive().max(60).optional(),
  minOfferRupees: z.coerce.number().int().min(0).optional(),
  pickupFrom: isoDate.optional(),
  pickupTo: isoDate.optional(),
  /** Only loads whose pickup is within this many km of the driver. */
  radiusKm: z.coerce.number().int().min(5).max(2000).optional(),
  /** The driver's browser/phone GPS position for "near me" (used for this search only, not stored). */
  lat,
  lng,
  /** Only loads one of my approved trucks can carry. */
  fitsMyTrucks: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
  sort: loadSort.default('newest'),
});

export const supplierLoadsQuerySchema = listQuerySchema.extend({
  status: z.enum(Object.values(LoadStatus) as [LoadStatus, ...LoadStatus[]]).optional(),
});

export const truckSearchQuerySchema = listQuerySchema.extend({
  city: z.string().trim().min(2, 'Choose a city').max(60),
  state: z.string().trim().min(2).max(60),
  /** Exact pickup point (from the map). When given, distances are measured from here instead of the city centre. */
  lat,
  lng,
  dropCity: z.string().trim().max(60).optional(),
  dropState: z.string().trim().max(60).optional(),
  truckType: truckTypeEnum.optional(),
  minCapacity: z.coerce.number().positive().max(60).optional(),
  availability: z.enum(['available', 'any']).default('any'),
  /** Max ₹ per km. */
  maxRatePerKm: z.coerce.number().positive().max(500).optional(),
  /** Max ₹ for the trip (needs dropCity). */
  maxFreight: z.coerce.number().positive().optional(),
  radiusKm: z.coerce.number().int().min(5).max(2000).default(200),
});

export const availabilitySchema = z
  .object({
    currentCity: z.string().trim().min(2, 'Choose your current city').max(60).optional(),
    currentState: z.string().trim().min(2).max(60).optional(),
    availableFrom: z.union([z.literal(''), z.null(), isoDate]).optional().transform((v) => (v === '' ? null : v)),
    ratePerKm: z.union([z.literal(''), z.null(), z.coerce.number().positive('Rate must be positive').max(500, 'Max ₹500/km')]).optional().transform((v) => (v === '' ? null : v)),
    lat,
    lng,
  })
  .refine((v) => (v.currentCity === undefined) === (v.currentState === undefined), { message: 'Send city and state together', path: ['currentState'] });

export const preferredRouteSchema = z
  .object({ fromCity: cityName('start'), fromState: stateName('start'), toCity: cityName('destination'), toState: stateName('destination') })
  .refine((v) => v.fromCity.toLowerCase() !== v.toCity.toLowerCase(), { message: 'Start and destination must differ', path: ['toCity'] });

export const inviteSchema = z.object({ vehicleId: z.string().uuid('Pick a truck') });

export const bookingStatusUpdateSchema = z.object({ status: z.enum(['IN_TRANSIT', 'DELIVERED', 'CANCELLED']), confirmAway: z.boolean().optional() });

export const myBookingsQuerySchema = listQuerySchema.extend({
  status: z.enum(Object.values(BookingStatus) as [BookingStatus, ...BookingStatus[]]).optional(),
  scope: z.enum(['active', 'past', 'all']).default('all'),
  /** Driver trips: started (live) or not started yet. */
  trip: z.enum(['started', 'notStarted']).optional(),
});

export type PostLoadInput = z.infer<typeof postLoadSchema>;
export type PlaceAutocompleteInput = z.infer<typeof placeAutocompleteSchema>;
export type RouteRequestInput = z.infer<typeof routeRequestSchema>;
export type ReturnLoadsQuery = z.infer<typeof returnLoadsQuerySchema>;
export type PlaceDetailsQuery = z.infer<typeof placeDetailsQuerySchema>;
export type ReverseGeocodeQuery = z.infer<typeof reverseGeocodeQuerySchema>;
export type QuoteInput = z.infer<typeof quoteSchema>;
export type LoadMarketQuery = z.infer<typeof loadMarketQuerySchema>;
export type SupplierLoadsQuery = z.infer<typeof supplierLoadsQuerySchema>;
export type TruckSearchQuery = z.infer<typeof truckSearchQuerySchema>;
export type AvailabilityInput = z.infer<typeof availabilitySchema>;
export type PreferredRouteInput = z.infer<typeof preferredRouteSchema>;
export type BookingStatusUpdateInput = z.infer<typeof bookingStatusUpdateSchema>;
export type MyBookingsQuery = z.infer<typeof myBookingsQuerySchema>;

// ---------------------------------------------------------------- Day 5B: trips, tracking, payments

export const tripActionSchema = z.object({
  action: z.enum(['START', 'LOADED', 'START_DELIVERY', 'COMPLETE']),
  /** The driver was told the truck is not at the stop (or can't be seen) and says the step is right. */
  confirmAway: z.boolean().optional(),
});

/** One GPS fix from the driver's phone. */
export const trackingLocationSchema = z.object({
  bookingId: z.string().uuid(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyM: z.number().min(0).max(100_000).nullish(),
  heading: z.number().min(-1).max(360).nullish(),
  speedKmph: z.number().min(0).max(300).nullish(),
  at: z.string().datetime({ offset: true }).optional(),
});
export const bookingLocationSchema = trackingLocationSchema.omit({ bookingId: true });

export const checkoutVerifySchema = z.object({
  razorpay_payment_id: z.string().min(4).max(64),
  razorpay_order_id: z.string().min(4).max(64),
  razorpay_signature: z.string().regex(/^[a-f0-9]{64}$/i, 'Bad signature'),
});

export const fareMethodSchema = z.object({ method: z.enum(FareMethod) });
/** An empty UPI ID removes it. */
export const driverUpiSchema = z.object({ upiId: z.union([z.literal(''), upiIdSchema]) });

export const refundSchema = z.object({
  /** Rupees; omit for a full refund of what is left. */
  amount: z.coerce.number().positive('Amount must be more than 0').max(10_000_000).optional(),
  reason: z.string().trim().min(3, 'Give a short reason').max(200),
});

export const adminPaymentsQuerySchema = listQuerySchema.extend({
  status: z.enum(['CREATED', 'AUTHORIZED', 'CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED', 'FAILED']).optional(),
});

export type TripActionInput = z.infer<typeof tripActionSchema>;
export type TrackingLocationBody = z.infer<typeof trackingLocationSchema>;
export type BookingLocationInput = z.infer<typeof bookingLocationSchema>;
export type CheckoutVerifyInput = z.infer<typeof checkoutVerifySchema>;
export type FareMethodInput = z.infer<typeof fareMethodSchema>;
export type DriverUpiInput = z.infer<typeof driverUpiSchema>;
export type RefundInput = z.infer<typeof refundSchema>;
export type AdminPaymentsQuery = z.infer<typeof adminPaymentsQuerySchema>;


// ---------------------------------------------------------------- maps module

const point = z.object({ lat: z.coerce.number().min(6).max(38), lng: z.coerce.number().min(68).max(98) });

/** POST /maps/places/autocomplete */
export const placeAutocompleteSchema = z.object({
  input: z.string().trim().min(2).max(120),
  /** One per search session (Google bills a session, not each keystroke). URL-safe, <= 36 chars. */
  sessionToken: z.string().regex(/^[A-Za-z0-9_-]{8,36}$/).optional(),
  /** Bias results near this point (e.g. the user's location or the pickup). */
  near: point.optional(),
  lang: z.enum(['en', 'hi']).default('en'),
});

/** GET /maps/places/:id */
export const placeDetailsQuerySchema = z.object({
  sessionToken: z.string().regex(/^[A-Za-z0-9_-]{8,36}$/).optional(),
  lang: z.enum(['en', 'hi']).default('en'),
});

/** GET /maps/reverse?lat=&lng= */
export const reverseGeocodeQuerySchema = point.extend({ lang: z.enum(['en', 'hi']).default('en') });

/** POST /maps/route */
export const routeRequestSchema = z.object({
  origin: point,
  destination: point,
  alternatives: z.boolean().default(true),
});

/** GET /loads/return */
export const returnLoadsQuerySchema = z.object({
  /** Where the driver will be free: an active trip's drop (bookingId) or a point (e.g. GPS). */
  bookingId: z.string().uuid().optional(),
  fromLat: point.shape.lat.optional(),
  fromLng: point.shape.lng.optional(),
  /** Where the driver wants to go back to: a preferred route id, a point, or (default) the driver's base city. */
  routeId: z.string().uuid().optional(),
  toLat: point.shape.lat.optional(),
  toLng: point.shape.lng.optional(),
  /** How far from the way back a pickup and drop may be. */
  corridorKm: z.coerce.number().int().min(5).max(150).default(40),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
