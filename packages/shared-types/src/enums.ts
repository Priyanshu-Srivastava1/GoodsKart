export const UserRole = {
  SUPPLIER: 'SUPPLIER',
  DRIVER: 'DRIVER',
  ADMIN: 'ADMIN',
} as const;
export type UserRole = (typeof UserRole)[keyof typeof UserRole];
/** Same values as the RoleName enum in the database. */
export type RoleName = UserRole;

/** Roles a person can pick in the mobile app. Admins are created on the server only. */
export type AppRole = Exclude<UserRole, 'ADMIN'>;

export const KycStatus = {
  NOT_STARTED: 'NOT_STARTED',
  SUBMITTED: 'SUBMITTED',
  VERIFIED: 'VERIFIED',
  REJECTED: 'REJECTED',
} as const;
export type KycStatus = (typeof KycStatus)[keyof typeof KycStatus];

export const BookingStatus = {
  REQUESTED: 'REQUESTED',
  ACCEPTED: 'ACCEPTED',
  IN_TRANSIT: 'IN_TRANSIT',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
} as const;
export type BookingStatus = (typeof BookingStatus)[keyof typeof BookingStatus];

export const TruckType = {
  MINI_TRUCK: 'MINI_TRUCK',
  PICKUP_8FT: 'PICKUP_8FT',
  LCV_14FT: 'LCV_14FT',
  TRUCK_19FT: 'TRUCK_19FT',
  TRUCK_32FT: 'TRUCK_32FT',
  TRAILER: 'TRAILER',
  CONTAINER: 'CONTAINER',
  TANKER: 'TANKER',
  WHEEL_6: 'WHEEL_6',
  WHEEL_10: 'WHEEL_10',
  WHEEL_12: 'WHEEL_12',
  WHEEL_14: 'WHEEL_14',
  WHEEL_16: 'WHEEL_16',
  WHEEL_18: 'WHEEL_18',
  WHEEL_22: 'WHEEL_22',
} as const;
export type TruckType = (typeof TruckType)[keyof typeof TruckType];

export const NotificationType = {
  BOOKING: 'BOOKING',
  PAYMENT: 'PAYMENT',
  KYC: 'KYC',
  SYSTEM: 'SYSTEM',
} as const;
export type NotificationType = (typeof NotificationType)[keyof typeof NotificationType];

export const VerificationStatus = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
} as const;
export type VerificationStatus = (typeof VerificationStatus)[keyof typeof VerificationStatus];

export const DocumentType = {
  DRIVING_LICENCE: 'DRIVING_LICENCE',
  VEHICLE_RC: 'VEHICLE_RC',
  VEHICLE_INSURANCE: 'VEHICLE_INSURANCE',
  VEHICLE_PERMIT: 'VEHICLE_PERMIT',
  PAN_CARD: 'PAN_CARD',
  GST_CERTIFICATE: 'GST_CERTIFICATE',
  AADHAAR: 'AADHAAR',
  OTHER: 'OTHER',
} as const;
export type DocumentType = (typeof DocumentType)[keyof typeof DocumentType];

export const LoadStatus = {
  OPEN: 'OPEN',
  BOOKED: 'BOOKED',
  CANCELLED: 'CANCELLED',
  EXPIRED: 'EXPIRED',
} as const;
export type LoadStatus = (typeof LoadStatus)[keyof typeof LoadStatus];

export const QuoteStatus = {
  PENDING: 'PENDING',
  ACCEPTED: 'ACCEPTED',
  DECLINED: 'DECLINED',
  WITHDRAWN: 'WITHDRAWN',
} as const;
export type QuoteStatus = (typeof QuoteStatus)[keyof typeof QuoteStatus];

/** ACCEPT_OFFER = driver agreed to the supplier's price; COUNTER = driver quoted their own price. */
export const QuoteKind = { ACCEPT_OFFER: 'ACCEPT_OFFER', COUNTER: 'COUNTER' } as const;
export type QuoteKind = (typeof QuoteKind)[keyof typeof QuoteKind];

export const InviteStatus = {
  PENDING: 'PENDING',
  ACCEPTED: 'ACCEPTED',
  REJECTED: 'REJECTED',
  CANCELLED: 'CANCELLED',
} as const;
export type InviteStatus = (typeof InviteStatus)[keyof typeof InviteStatus];

/** Truck availability shown in search. */
export const Availability = {
  AVAILABLE: 'AVAILABLE',
  ON_TRIP: 'ON_TRIP',
  AVAILABLE_LATER: 'AVAILABLE_LATER',
  OFFLINE: 'OFFLINE',
} as const;
export type Availability = (typeof Availability)[keyof typeof Availability];

/** Result of a government record check (Vahan / Sarathi through an authorised provider). */
export const RegistryCheck = {
  NOT_CHECKED: 'NOT_CHECKED',
  MATCHED: 'MATCHED',
  NOT_FOUND: 'NOT_FOUND',
  MISMATCH: 'MISMATCH',
  UNAVAILABLE: 'UNAVAILABLE',
} as const;
export type RegistryCheck = (typeof RegistryCheck)[keyof typeof RegistryCheck];

export const VerificationKind = { VEHICLE_RC: 'VEHICLE_RC', DRIVING_LICENCE: 'DRIVING_LICENCE' } as const;
export type VerificationKind = (typeof VerificationKind)[keyof typeof VerificationKind];

export const VerificationAction = {
  CONSENT_GIVEN: 'CONSENT_GIVEN',
  CHECK_STARTED: 'CHECK_STARTED',
  CHECK_RESULT: 'CHECK_RESULT',
  DOCUMENT_UPLOADED: 'DOCUMENT_UPLOADED',
  ADMIN_APPROVED: 'ADMIN_APPROVED',
  ADMIN_REJECTED: 'ADMIN_REJECTED',
  DETAILS_CORRECTED: 'DETAILS_CORRECTED',
  AUTO_APPROVED: 'AUTO_APPROVED',
} as const;
export type VerificationAction = (typeof VerificationAction)[keyof typeof VerificationAction];

/** Day 5B driver trip flow. Live tracking runs in TO_PICKUP, LOADED and TO_DROP only. */
export const TripStage = {
  NOT_STARTED: 'NOT_STARTED',
  TO_PICKUP: 'TO_PICKUP',
  LOADED: 'LOADED',
  TO_DROP: 'TO_DROP',
  COMPLETED: 'COMPLETED',
} as const;
export type TripStage = (typeof TripStage)[keyof typeof TripStage];
export const TRACKING_STAGES: readonly TripStage[] = ['TO_PICKUP', 'LOADED', 'TO_DROP'];

/** Driver buttons: Start Trip, Goods Loaded, Start Delivery, Complete Trip. ("Navigate" opens the phone's maps app and changes nothing.) */
export const TripAction = {
  START: 'START',
  LOADED: 'LOADED',
  START_DELIVERY: 'START_DELIVERY',
  COMPLETE: 'COMPLETE',
} as const;
export type TripAction = (typeof TripAction)[keyof typeof TripAction];

/** How the customer pays the driver directly. */
export const FareMethod = { UPI: 'UPI', CASH: 'CASH' } as const;
export type FareMethod = (typeof FareMethod)[keyof typeof FareMethod];

export const PaymentStatus = {
  CREATED: 'CREATED',
  AUTHORIZED: 'AUTHORIZED',
  CAPTURED: 'CAPTURED',
  PARTIALLY_REFUNDED: 'PARTIALLY_REFUNDED',
  REFUNDED: 'REFUNDED',
  FAILED: 'FAILED',
} as const;
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];

export const RefundStatus = { PENDING: 'PENDING', PROCESSED: 'PROCESSED', FAILED: 'FAILED' } as const;
export type RefundStatus = (typeof RefundStatus)[keyof typeof RefundStatus];
