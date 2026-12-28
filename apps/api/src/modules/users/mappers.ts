import { hasLicenceEvidence, PARIVAHAN_SOURCE } from '@goodskart/shared-types';
import type {
  Address,
  Booking,
  DocumentRecord,
  DriverProfile,
  KycStatus,
  Me,
  RoleName,
  SupplierProfile,
  User,
  UserRole as PersonaRole,
  Vehicle,
  VehicleRegistryDetails,
} from '@goodskart/shared-types';
import type { Prisma } from '../../generated/prisma/client';
import { mediaPath } from '../../common/media';

/** What `hasProof` needs from the user row. */
export const proofDocs = { select: { type: true, status: true } } satisfies Prisma.User$documentsArgs;

/** Prisma include that loads everything needed to build a `Me`. */
export const meInclude = {
  roles: true,
  supplier: { include: { _count: { select: { bookings: true } } } },
  driver: { include: { vehicles: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] } } },
  addresses: { where: { isDefault: true }, take: 1 },
  documents: proofDocs,
} satisfies Prisma.UserInclude;

export type UserWithAll = Prisma.UserGetPayload<{ include: typeof meInclude }>;

/** The persona shown in the apps. DRIVER/SUPPLIER win over ADMIN so an internal tester still sees the app. */
export function personaRole(roles: RoleName[]): PersonaRole | null {
  if (roles.includes('DRIVER')) return 'DRIVER';
  if (roles.includes('SUPPLIER')) return 'SUPPLIER';
  if (roles.includes('ADMIN')) return 'ADMIN';
  return null;
}

const iso = (d: Date) => d.toISOString();
const num = (d: Prisma.Decimal | null | undefined) => (d == null ? null : Number(d));

export function toVehicle(v: Prisma.VehicleGetPayload<object>): Vehicle {
  return {
    id: v.id,
    registrationNumber: v.registrationNumber,
    truckType: v.truckType,
    capacityTonnes: Number(v.capacityTonnes),
    make: v.make,
    model: v.model,
    manufactureYear: v.manufactureYear,
    isPrimary: v.isPrimary,
    status: v.status,
    photoUrl: mediaPath(v.photoKey),
    reviewNote: v.reviewNote,
    reviewedAt: v.reviewedAt ? iso(v.reviewedAt) : null,
    registryCheck: v.registryCheck,
    registrySource: v.registrySource,
    registryCheckedAt: v.registryCheckedAt ? iso(v.registryCheckedAt) : null,
    registryDetails: (v.registryDetails as VehicleRegistryDetails | null) ?? null,
    createdAt: iso(v.createdAt),
  };
}

export function toAddress(a: Prisma.AddressGetPayload<object>, location: { lat: number; lng: number } | null = null): Address {
  return {
    id: a.id,
    label: a.label,
    line1: a.line1,
    line2: a.line2,
    landmark: a.landmark,
    city: a.city,
    state: a.state,
    pincode: a.pincode,
    location,
    isDefault: a.isDefault,
    createdAt: iso(a.createdAt),
  };
}

export function toDocument(d: Prisma.DocumentGetPayload<object>): DocumentRecord {
  return {
    id: d.id,
    type: d.type,
    number: d.number,
    vehicleId: d.vehicleId,
    fileName: d.fileName,
    mimeType: d.mimeType,
    sizeBytes: d.sizeBytes,
    status: d.status,
    reviewNote: d.reviewNote,
    reviewedAt: d.reviewedAt ? iso(d.reviewedAt) : null,
    createdAt: iso(d.createdAt),
  };
}

type DriverRow = Prisma.DriverProfileGetPayload<{ include: { vehicles: true } }>;
type SupplierRow = Prisma.SupplierProfileGetPayload<{ include: { _count: { select: { bookings: true } } } }>;
type UserLite = { name: string | null; phone: string | null; documents: DocLite[] };
type DocLite = { type: DocumentRecord['type']; status: DocumentRecord['status'] };
type AddressLite = { city: string; state: string } | undefined;

const driverProof = (d: Pick<DriverRow, 'dlRegistryCheck' | 'dlRegistrySource'>, docs: DocLite[]) =>
  hasLicenceEvidence({ registryCheck: d.dlRegistryCheck, registrySource: d.dlRegistrySource }, docs.filter((x) => x.type === 'DRIVING_LICENCE'));
const supplierProof = (s: Pick<SupplierRow, 'gstin'>, docs: DocLite[]) => !!s.gstin || docs.some((x) => x.status !== 'REJECTED');
/** The same two rules as database filters. */
export const driverHasProof: Prisma.DriverProfileWhereInput = {
  OR: [{ dlRegistryCheck: 'MATCHED', dlRegistrySource: { not: PARIVAHAN_SOURCE } }, { user: { documents: { some: { type: 'DRIVING_LICENCE', status: { not: 'REJECTED' } } } } }],
};
export const supplierHasProof: Prisma.SupplierProfileWhereInput = {
  OR: [{ gstin: { not: null } }, { user: { documents: { some: { status: { not: 'REJECTED' } } } } }],
};

export function toDriverProfile(d: DriverRow, user: UserLite): DriverProfile {
  const primary = d.vehicles.find((v) => v.isPrimary) ?? d.vehicles[0] ?? null;
  return {
    id: d.id,
    userId: d.userId,
    name: user.name ?? '',
    phone: user.phone ?? '',
    licenseNumber: d.licenseNumber,
    licenseExpiry: d.licenseExpiry ? d.licenseExpiry.toISOString().slice(0, 10) : null,
    city: d.baseCity,
    state: d.baseState,
    kycStatus: d.kycStatus,
    hasProof: driverProof(d, user.documents),
    kycNote: d.kycNote,
    isOnline: d.isOnline,
    rating: num(d.rating),
    completedTrips: d.completedTrips,
    primaryVehicle: primary ? toVehicle(primary) : null,
    vehicleCount: d.vehicles.length,
    createdAt: iso(d.createdAt),
  };
}

export function toSupplierProfile(s: SupplierRow, user: UserLite, address: AddressLite): SupplierProfile {
  return {
    id: s.id,
    userId: s.userId,
    businessName: s.businessName,
    contactName: user.name ?? '',
    phone: user.phone ?? '',
    gstin: s.gstin,
    goodsCategory: s.goodsCategory,
    city: address?.city ?? '',
    state: address?.state ?? '',
    kycStatus: s.kycStatus,
    hasProof: supplierProof(s, user.documents),
    kycNote: s.kycNote,
    totalBookings: s._count.bookings,
    createdAt: iso(s.createdAt),
  };
}

export function toUser(u: UserWithAll): User {
  const roles = u.roles.map((r) => r.role);
  const persona = personaRole(roles);
  const kycStatus: KycStatus =
    persona === 'DRIVER'
      ? (u.driver?.kycStatus ?? 'NOT_STARTED')
      : persona === 'SUPPLIER'
        ? (u.supplier?.kycStatus ?? 'NOT_STARTED')
        : persona === 'ADMIN'
          ? 'VERIFIED'
          : 'NOT_STARTED';
  return {
    id: u.id,
    phone: u.phone,
    name: u.name,
    email: u.email,
    roles,
    role: persona,
    kycStatus,
    hasProof: persona === 'DRIVER' ? !!u.driver && driverProof(u.driver, u.documents) : persona === 'SUPPLIER' ? !!u.supplier && supplierProof(u.supplier, u.documents) : false,
    hasPassword: !!u.passwordHash,
    hasGoogle: !!u.googleId,
    avatarUrl: u.avatarUrl,
    createdAt: iso(u.createdAt),
  };
}

export function toMe(u: UserWithAll): Me {
  return {
    ...toUser(u),
    supplierProfile: u.supplier ? toSupplierProfile(u.supplier, u, u.addresses[0]) : null,
    driverProfile: u.driver ? toDriverProfile(u.driver, u) : null,
  };
}

/** Onboarding is done once the persona has a profile. */
export function needsOnboarding(u: UserWithAll): boolean {
  const persona = personaRole(u.roles.map((r) => r.role));
  if (persona === 'ADMIN') return false;
  if (persona === 'DRIVER') return !u.driver;
  if (persona === 'SUPPLIER') return !u.supplier;
  return true;
}

export const bookingInclude = {
  supplier: { select: { businessName: true, user: { select: { phone: true } } } },
  driver: { select: { user: { select: { name: true, phone: true } } } },
  vehicle: { select: { registrationNumber: true } },
  payments: { where: { status: { not: 'FAILED' } }, orderBy: { createdAt: 'desc' }, take: 1, select: { status: true } },
} satisfies Prisma.BookingInclude;

export function toBooking(b: Prisma.BookingGetPayload<{ include: typeof bookingInclude }>): Booking {
  return {
    id: b.id,
    code: b.code,
    supplierId: b.supplierId,
    supplierName: b.supplier.businessName,
    driverId: b.driverId,
    driverName: b.driver?.user.name ?? null,
    pickup: { address: b.pickupAddress, city: b.pickupCity, state: b.pickupState, lat: b.pickupLat, lng: b.pickupLng },
    drop: { address: b.dropAddress, city: b.dropCity, state: b.dropState, lat: b.dropLat, lng: b.dropLng },
    goodsType: b.goodsType,
    weightTonnes: Number(b.weightTonnes),
    truckType: b.truckType,
    distanceKm: b.distanceKm,
    fare: Number(b.farePaise),
    status: b.status,
    pickupAt: iso(b.pickupAt),
    createdAt: iso(b.createdAt),
    loadId: b.loadId,
    vehicleNumber: b.vehicle?.registrationNumber ?? null,
    supplierPhone: b.supplier.user.phone,
    driverPhone: b.driver?.user.phone ?? null,
    tripStage: b.tripStage,
    // A CREATED order is an abandoned or open checkout, not a payment.
    paymentStatus: b.payments[0] && b.payments[0].status !== 'CREATED' ? b.payments[0].status : null,
    fareReceived: b.fareReceivedMethod,
  };
}
