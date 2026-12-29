import type { Availability, BookingStatus, DocumentType, KycStatus, LoadStatus, PaymentStatus, QuoteStatus, RegistryCheck, TruckType, VerificationAction, VerificationStatus } from './enums';
import type { Booking, Paise } from './models';

/** ₹ with Indian digit grouping, e.g. 1234567 paise -> "₹12,345.67" */
export function formatINR(paise: Paise, opts: { compact?: boolean; decimals?: boolean } = {}): string {
  const rupees = paise / 100;
  if (opts.compact) {
    if (rupees >= 1_00_00_000) return `₹${trim(rupees / 1_00_00_000)} Cr`;
    if (rupees >= 1_00_000) return `₹${trim(rupees / 1_00_000)} L`;
    if (rupees >= 1_000) return `₹${trim(rupees / 1_000)}K`;
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: opts.decimals ? 2 : 0,
    minimumFractionDigits: opts.decimals ? 2 : 0,
  }).format(rupees);
}

function trim(n: number): string {
  return n.toFixed(n >= 100 ? 0 : 1).replace(/\.0$/, '');
}

export function formatNumberIN(n: number): string {
  return new Intl.NumberFormat('en-IN').format(n);
}

/** "+91 98765 43210" */
export function formatIndianPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '').slice(-10);
  if (digits.length !== 10) return phone;
  return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
}

export const truckTypeLabel: Record<TruckType, string> = {
  MINI_TRUCK: 'Mini truck (≤1 T)',
  PICKUP_8FT: 'Pickup 8 ft',
  LCV_14FT: 'LCV 14 ft',
  TRUCK_19FT: 'Truck 19 ft',
  TRUCK_32FT: 'Truck 32 ft',
  TRAILER: 'Trailer',
  CONTAINER: 'Container',
  TANKER: 'Tanker',
  WHEEL_6: '6 wheeler',
  WHEEL_10: '10 wheeler',
  WHEEL_12: '12 wheeler',
  WHEEL_14: '14 wheeler',
  WHEEL_16: '16 wheeler',
  WHEEL_18: '18 wheeler',
  WHEEL_22: '22 wheeler',
};

export const bookingStatusLabel: Record<BookingStatus, string> = {
  REQUESTED: 'Requested',
  ACCEPTED: 'Driver assigned',
  IN_TRANSIT: 'In transit',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

export const kycStatusLabel: Record<KycStatus, string> = {
  NOT_STARTED: 'Not started',
  SUBMITTED: 'Under review',
  VERIFIED: 'Verified',
  REJECTED: 'Rejected',
};

export function initials(name: string | null | undefined): string {
  if (!name) return '?';
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}

export const documentTypeLabel: Record<DocumentType, string> = {
  DRIVING_LICENCE: 'Driving licence',
  VEHICLE_RC: 'Vehicle RC',
  VEHICLE_INSURANCE: 'Vehicle insurance',
  VEHICLE_PERMIT: 'Permit',
  PAN_CARD: 'PAN card',
  GST_CERTIFICATE: 'GST certificate',
  AADHAAR: 'Aadhaar',
  OTHER: 'Other',
};

export const verificationStatusLabel: Record<VerificationStatus, string> = {
  PENDING: 'Pending review',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

export const registryCheckLabel: Record<RegistryCheck, string> = {
  NOT_CHECKED: 'Not checked',
  MATCHED: 'Record found',
  NOT_FOUND: 'No record found',
  MISMATCH: 'Does not match',
  UNAVAILABLE: 'Manual review',
};

export const verificationActionLabel: Record<VerificationAction, string> = {
  CONSENT_GIVEN: 'Consent given',
  CHECK_STARTED: 'Record check started',
  CHECK_RESULT: 'Record check result',
  DOCUMENT_UPLOADED: 'Document uploaded',
  ADMIN_APPROVED: 'Approved by admin',
  ADMIN_REJECTED: 'Rejected by admin',
  DETAILS_CORRECTED: 'Details corrected by driver',
  AUTO_APPROVED: 'Approved automatically',
};

/** Mask a licence number for logs and lists: MH1220110012345 -> MH12*******2345 */
export function maskLicence(n: string): string {
  return n.length <= 8 ? n : `${n.slice(0, 4)}${'*'.repeat(n.length - 8)}${n.slice(-4)}`;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export const loadStatusLabel: Record<LoadStatus, string> = {
  OPEN: 'Open for offers',
  BOOKED: 'Truck booked',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
};

export const quoteStatusLabel: Record<QuoteStatus, string> = {
  PENDING: 'Waiting for supplier',
  ACCEPTED: 'Accepted',
  DECLINED: 'Declined',
  WITHDRAWN: 'Withdrawn',
};

export const availabilityLabel: Record<Availability, string> = {
  AVAILABLE: 'Available now',
  ON_TRIP: 'On a trip',
  AVAILABLE_LATER: 'Available later',
  OFFLINE: 'Offline',
};

/** Address with its PIN code, written once: an address picked from the map search already has it ("Patna 800001"). */
export const addressWithPin = (address: string, pincode?: string | null) =>
  !pincode || address.replace(/(\d{3}) (\d{3})/g, '$1$2').includes(pincode) ? address : [address, pincode].filter(Boolean).join(', ');

/** "12 Dec" / "12 Dec 2027" for a YYYY-MM-DD or ISO date. */
export function formatShortDate(d: string): string {
  const date = new Date(d.length === 10 ? `${d}T00:00:00` : d);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** The text inside a UPI QR: any UPI app that scans it opens with the driver and the fare filled in. */
export function upiPayLink(p: { upiId: string; name?: string | null; amount?: Paise; note: string }): string {
  const name = p.name ? `&pn=${encodeURIComponent(p.name)}` : '';
  const amount = p.amount ? `&am=${(p.amount / 100).toFixed(2)}` : '';
  return `upi://pay?pa=${p.upiId}${name}${amount}&cu=INR&tn=${encodeURIComponent(p.note)}`;
}

export const isPaidOnline = (s: PaymentStatus | null | undefined) => s === 'AUTHORIZED' || s === 'CAPTURED' || s === 'PARTIALLY_REFUNDED';

/** Delivered, but the driver has not confirmed the fare and it was not paid online. */
export const isFareDue = (b: Pick<Booking, 'status' | 'fareReceived' | 'paymentStatus'>) => b.status === 'DELIVERED' && !b.fareReceived && !isPaidOnline(b.paymentStatus);
