import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { DriverHomeSummary, SupplierHomeSummary } from '@goodskart/shared-types';
import { Prisma } from '../../generated/prisma/client';
import { driverLocation, todayDate } from '../../common/geo';
import { TRUCK_TYPE_FITS } from '../../common/truck-match';
import { PrismaService } from '../../prisma/prisma.service';
import { AvailabilityService } from '../availability/availability.service';
import { loadInclude, toLoad } from '../loads/load.mappers';
import { LoadsService } from '../loads/loads.service';
import { bookingInclude, toBooking, toVehicle } from './mappers';

const NEARBY_RADIUS_M = 150_000;

function monthStart() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

@Injectable()
export class HomeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly loads: LoadsService,
    private readonly availability: AvailabilityService,
  ) {}

  async supplier(userId: string): Promise<SupplierHomeSummary> {
    const supplier = await this.prisma.supplierProfile.findUnique({ where: { userId } });
    if (!supplier) throw new NotFoundException({ message: 'Finish onboarding first', code: 'NO_PROFILE' });
    await this.loads.expireOldLoads();
    const since = monthStart();
    const [active, delivered, spend, openLoads, newOffers, recentLoads, recent] = await Promise.all([
      this.prisma.booking.count({ where: { supplierId: supplier.id, status: { in: ['REQUESTED', 'ACCEPTED', 'IN_TRANSIT'] } } }),
      this.prisma.booking.count({ where: { supplierId: supplier.id, status: 'DELIVERED', createdAt: { gte: since } } }),
      this.prisma.booking.aggregate({
        where: { supplierId: supplier.id, createdAt: { gte: since }, status: { not: 'CANCELLED' } },
        _sum: { farePaise: true },
      }),
      this.prisma.load.count({ where: { supplierId: supplier.id, status: 'OPEN' } }),
      this.prisma.loadQuote.count({ where: { status: 'PENDING', load: { supplierId: supplier.id, status: 'OPEN' } } }),
      this.prisma.load.findMany({ where: { supplierId: supplier.id, status: 'OPEN' }, include: loadInclude, orderBy: { createdAt: 'desc' }, take: 5 }),
      this.prisma.booking.findMany({ where: { supplierId: supplier.id }, include: bookingInclude, orderBy: { createdAt: 'desc' }, take: 5 }),
    ]);
    return {
      activeBookings: active,
      deliveredThisMonth: delivered,
      spendThisMonth: Number(spend._sum.farePaise ?? 0),
      openLoads,
      newOffers,
      recentLoads: recentLoads.map(toLoad),
      recentBookings: recent.map(toBooking),
    };
  }

  async driver(userId: string): Promise<DriverHomeSummary> {
    const driver = await this.prisma.driverProfile.findUnique({ where: { userId }, include: { vehicles: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] } } });
    if (!driver) throw new NotFoundException({ message: 'Finish onboarding first', code: 'NO_PROFILE' });
    await this.loads.expireOldLoads();
    const verified = driver.kycStatus === 'VERIFIED';
    const [availability, earnings, routes, active, requests, nearby] = await Promise.all([
      this.availability.get(userId),
      this.availability.earnings(userId),
      this.availability.routes(userId),
      this.prisma.booking.findMany({ where: { driverId: driver.id, status: { in: ['ACCEPTED', 'IN_TRANSIT'] } }, include: bookingInclude, orderBy: { pickupAt: 'asc' } }),
      verified ? this.loads.requests(userId) : Promise.resolve([]),
      verified ? this.nearbyLoadIds(driver.id) : Promise.resolve([] as string[]),
    ]);
    return {
      isOnline: driver.isOnline,
      kycVerified: verified,
      availability,
      earnings,
      completedTrips: driver.completedTrips,
      rating: driver.rating == null ? null : Number(driver.rating),
      vehicles: driver.vehicles.map(toVehicle),
      preferredRoutes: routes,
      activeTrips: active.map(toBooking),
      loadRequests: requests,
      nearbyLoads: await this.loads.forDriver(driver.id, nearby),
    };
  }

  /** Up to 10 open loads the driver's trucks fit: nearest pickups within 150 km (PostGIS), then loads on the driver's preferred routes. */
  private async nearbyLoadIds(driverId: string): Promise<string[]> {
    const here = await driverLocation(this.prisma, driverId);
    const today = todayDate();
    // Only loads one of the driver's approved trucks can carry, and not ones they dismissed.
    const notDismissed = Prisma.sql`NOT EXISTS (SELECT 1 FROM "LoadDismissal" d WHERE d."loadId" = l.id AND d."driverId" = ${driverId}::uuid)
      AND EXISTS (SELECT 1 FROM "Vehicle" v WHERE v."driverId" = ${driverId}::uuid AND v.status = 'APPROVED'
        AND v."capacityTonnes" >= GREATEST(l."weightTonnes", l."minCapacityTonnes") AND ${TRUCK_TYPE_FITS})`;
    const near = here
      ? await this.prisma.$queryRaw<{ id: string }[]>`
          SELECT l.id FROM "Load" l
          WHERE l.status = 'OPEN' AND l."pickupDate" >= ${today}::date AND ${notDismissed}
            AND ST_DWithin(l."pickupPoint", ST_SetSRID(ST_MakePoint(${here.lng}, ${here.lat}), 4326)::geography, ${NEARBY_RADIUS_M})
          ORDER BY ST_Distance(l."pickupPoint", ST_SetSRID(ST_MakePoint(${here.lng}, ${here.lat}), 4326)::geography) LIMIT 10`
      : [];
    const onRoutes = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT l.id FROM "Load" l JOIN "PreferredRoute" r ON r."driverId" = ${driverId}::uuid
        AND lower(r."fromState") = lower(l."pickupState") AND lower(r."toState") = lower(l."dropState")
      WHERE l.status = 'OPEN' AND l."pickupDate" >= ${today}::date AND ${notDismissed}
      ORDER BY l."pickupDate" ASC LIMIT 10`;
    return [...new Set([...near, ...onRoutes].map((r) => r.id))].slice(0, 10);
  }

  async setOnline(userId: string, isOnline: boolean) {
    const driver = await this.prisma.driverProfile.findUnique({ where: { userId } });
    if (!driver) throw new ForbiddenException({ message: 'Finish onboarding before going online', code: 'NO_PROFILE' });
    if (isOnline && driver.kycStatus !== 'VERIFIED') {
      throw new ForbiddenException({ message: 'You can go online once your documents are verified', code: 'KYC_PENDING' });
    }
    await this.prisma.driverProfile.update({ where: { id: driver.id }, data: { isOnline, lastSeenAt: new Date() } });
    return { isOnline };
  }
}
