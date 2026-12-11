import { estimateFreight, type Load, type LoadForDriver, type LoadInvite, type LoadQuote, type QuoteDriverInfo, type QuoteVehicleInfo } from '@goodskart/shared-types';
import type { Prisma } from '../../generated/prisma/client';
import { mediaPath } from '../../common/media';
import { dateOnly } from '../../common/geo';

const iso = (d: Date) => d.toISOString();
const num = (d: Prisma.Decimal | null | undefined) => (d == null ? null : Number(d));

export const loadInclude = {
  photos: { orderBy: { createdAt: 'asc' } },
  supplier: {
    include: {
      user: { select: { name: true, addresses: { where: { isDefault: true }, take: 1, select: { city: true, state: true } } } },
      _count: { select: { loads: true } },
    },
  },
  _count: { select: { quotes: { where: { status: 'PENDING' } } } },
} satisfies Prisma.LoadInclude;
export type LoadRow = Prisma.LoadGetPayload<{ include: typeof loadInclude }>;

export function toLoad(l: LoadRow): Load {
  const addr = l.supplier.user.addresses[0];
  const truckForEstimate = l.truckType ?? (Number(l.minCapacityTonnes) > 16 ? 'TRAILER' : Number(l.minCapacityTonnes) > 9 ? 'TRUCK_32FT' : Number(l.minCapacityTonnes) > 4 ? 'TRUCK_19FT' : 'LCV_14FT');
  return {
    id: l.id,
    code: l.code,
    status: l.status,
    pickup: { address: l.pickupAddress, city: l.pickupCity, state: l.pickupState, pincode: l.pickupPincode ?? undefined, lat: l.pickupLat, lng: l.pickupLng },
    drop: { address: l.dropAddress, city: l.dropCity, state: l.dropState, pincode: l.dropPincode ?? undefined, lat: l.dropLat, lng: l.dropLng },
    pickupDate: dateOnly(l.pickupDate),
    goodsCategory: l.goodsCategory,
    goodsDescription: l.goodsDescription,
    weightTonnes: Number(l.weightTonnes),
    dimensions: l.lengthFt && l.widthFt && l.heightFt ? { lengthFt: Number(l.lengthFt), widthFt: Number(l.widthFt), heightFt: Number(l.heightFt) } : null,
    truckType: l.truckType,
    minCapacityTonnes: Number(l.minCapacityTonnes),
    loadingInstructions: l.loadingInstructions,
    unloadingInstructions: l.unloadingInstructions,
    distanceKm: l.distanceKm,
    offer: Number(l.offerPaise),
    estimatedFreight: estimateFreight(truckForEstimate, l.distanceKm),
    photos: l.photos.map((p) => ({ id: p.id, url: mediaPath(p.storageKey)!, fileName: p.fileName })),
    supplier: {
      id: l.supplier.id,
      businessName: l.supplier.businessName,
      contactName: l.supplier.user.name ?? '',
      city: addr?.city ?? l.pickupCity,
      state: addr?.state ?? l.pickupState,
      verified: l.supplier.kycStatus === 'VERIFIED',
      loadsPosted: l.supplier._count.loads,
      memberSince: iso(l.supplier.createdAt),
    },
    quoteCount: l._count.quotes,
    createdAt: iso(l.createdAt),
  };
}

export const quoteInclude = {
  driver: { include: { user: { select: { name: true } } } },
  vehicle: true,
} satisfies Prisma.LoadQuoteInclude;
type QuoteRow = Prisma.LoadQuoteGetPayload<{ include: typeof quoteInclude }>;

export function toDriverInfo(d: QuoteRow['driver']): QuoteDriverInfo {
  return { id: d.id, name: d.user.name ?? 'Driver', rating: num(d.rating), completedTrips: d.completedTrips, verified: d.kycStatus === 'VERIFIED' };
}
export function toVehicleInfo(v: QuoteRow['vehicle']): QuoteVehicleInfo {
  return { id: v.id, registrationNumber: v.registrationNumber, truckType: v.truckType, capacityTonnes: Number(v.capacityTonnes), photoUrl: mediaPath(v.photoKey) };
}

export function toQuote(q: QuoteRow): LoadQuote {
  return {
    id: q.id,
    loadId: q.loadId,
    kind: q.kind,
    amount: Number(q.amountPaise),
    message: q.message,
    status: q.status,
    driver: toDriverInfo(q.driver),
    vehicle: toVehicleInfo(q.vehicle),
    createdAt: iso(q.createdAt),
    updatedAt: iso(q.updatedAt),
  };
}

export const inviteInclude = { ...quoteInclude, load: { include: loadInclude } } satisfies Prisma.LoadInviteInclude;
type InviteRow = Prisma.LoadInviteGetPayload<{ include: typeof quoteInclude }> & { load?: LoadRow };

export function toInvite(i: InviteRow): LoadInvite {
  return {
    id: i.id,
    loadId: i.loadId,
    status: i.status,
    driver: toDriverInfo(i.driver),
    vehicle: toVehicleInfo(i.vehicle),
    load: i.load ? toLoad(i.load) : null,
    createdAt: iso(i.createdAt),
  };
}

/** Driver-specific includes: their own quote, save and invite for each load. */
export const driverLoadInclude = (driverId: string) =>
  ({
    ...loadInclude,
    quotes: { where: { driverId }, include: quoteInclude },
    saves: { where: { driverId } },
    invites: { where: { driverId }, include: quoteInclude },
  }) satisfies Prisma.LoadInclude;
type DriverLoadRow = Prisma.LoadGetPayload<{ include: ReturnType<typeof driverLoadInclude> }>;

export function toLoadForDriver(l: DriverLoadRow, distanceFromYouKm: number | null, onPreferredRoute: boolean): LoadForDriver {
  return {
    ...toLoad(l),
    distanceFromYouKm,
    saved: l.saves.length > 0,
    myQuote: l.quotes[0] ? toQuote(l.quotes[0]) : null,
    invite: l.invites[0] ? toInvite(l.invites[0]) : null,
    onPreferredRoute,
  };
}
