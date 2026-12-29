import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { estimateFreight, findCity, FREIGHT_RATES, matchingTruckTypes, roadDistanceKm, type Availability, type Paginated, type TruckSearchResult, type TruckType } from '@goodskart/shared-types';
import { truckSearchQuerySchema, type TruckSearchQuery } from '@goodskart/validation';
import { Roles } from '../../common/auth';
import { dateOnly, locate, todayDate } from '../../common/geo';
import { mediaPath } from '../../common/media';
import { ZodPipe } from '../../common/zod.pipe';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/** SQL CASE giving the market rate (paise/km) for v."truckType", generated from FREIGHT_RATES so both stay in sync. */
const col = (field: 'perKm' | 'minimum') =>
  Prisma.raw(
    `CASE v."truckType" ${Object.entries(FREIGHT_RATES)
      .map(([t, r]) => `WHEN '${t}' THEN ${r[field]}`)
      .join(' ')} END`,
  );

interface Row {
  vehicleId: string;
  km: number | null;
  onTrip: boolean;
  rate: number;
  rank: number;
}

/** City centre only: suppliers never see a free truck's exact GPS position. */
function cityPoint(city: string, state: string) {
  const c = findCity(city, state) ?? findCity(city);
  return c ? { lat: c.lat, lng: c.lng } : null;
}

@Injectable()
export class VehicleSearchService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Verified drivers' approved trucks near a city, with availability, distance and an estimated freight.
   * Everything that filters or sorts runs in PostGIS; pagination is exact.
   */
  async search(q: TruckSearchQuery): Promise<Paginated<TruckSearchResult> & { tripKm: number | null }> {
    // Exact pickup point from the map when given, else the city centre.
    const origin = q.lat != null && q.lng != null ? { lat: q.lat, lng: q.lng } : locate(q.city, q.state);
    const tripKm = q.dropCity && q.dropState ? roadDistanceKm(origin, locate(q.dropCity, q.dropState)) : null;
    const point = Prisma.sql`ST_SetSRID(ST_MakePoint(${origin.lng}, ${origin.lat}), 4326)::geography`;
    const today = todayDate();

    const filters: Prisma.Sql[] = [Prisma.sql`TRUE`];
    if (q.truckType) filters.push(Prisma.sql`t."truckType"::text IN (${Prisma.join(matchingTruckTypes(q.truckType))})`);
    if (q.minCapacity) filters.push(Prisma.sql`t.capacity >= ${q.minCapacity}`);
    if (q.availability === 'available') filters.push(Prisma.sql`t.rank = 0`);
    if (q.maxRatePerKm) filters.push(Prisma.sql`t.rate <= ${Math.round(q.maxRatePerKm * 100)}`);
    if (q.maxFreight && tripKm) filters.push(Prisma.sql`GREATEST(t.minimum, t.rate * ${tripKm}) <= ${Math.round(q.maxFreight * 100)}`);
    if (q.search) filters.push(Prisma.sql`(t."registrationNumber" ILIKE ${`%${q.search.replace(/\s/g, '')}%`} OR t.name ILIKE ${`%${q.search}%`})`);
    const where = Prisma.join(filters, ' AND ');

    const base = Prisma.sql`
      WITH t AS (
        SELECT v.id AS "vehicleId", v."truckType", v."capacityTonnes" AS capacity, v."registrationNumber", u.name,
          CASE WHEN dp."lastLocation" IS NULL THEN NULL ELSE ST_Distance(dp."lastLocation", ${point}) / 1000 END AS km,
          EXISTS (SELECT 1 FROM "Booking" b WHERE b."vehicleId" = v.id AND b.status = 'IN_TRANSIT') AS "onTrip",
          COALESCE(dp."ratePerKmPaise", ${col('perKm')}) AS rate,
          ${col('minimum')} AS minimum,
          CASE
            WHEN EXISTS (SELECT 1 FROM "Booking" b WHERE b."vehicleId" = v.id AND b.status = 'IN_TRANSIT') THEN 2
            WHEN dp."isOnline" AND (dp."availableFrom" IS NULL OR dp."availableFrom" <= ${today}::date) THEN 0
            WHEN dp."availableFrom" > ${today}::date THEN 1
            ELSE 3
          END AS rank
        FROM "Vehicle" v
        JOIN "DriverProfile" dp ON dp.id = v."driverId"
        JOIN "User" u ON u.id = dp."userId"
        WHERE v.status = 'APPROVED' AND dp."kycStatus" = 'VERIFIED' AND u.status = 'ACTIVE'
          AND (
            (dp."lastLocation" IS NOT NULL AND ST_DWithin(dp."lastLocation", ${point}, ${q.radiusKm * 1000}))
            OR (dp."lastLocation" IS NULL AND lower(COALESCE(dp."currentState", dp."baseState")) = lower(${q.state}))
          )
      )`;
    const [rows, count] = await Promise.all([
      this.prisma.$queryRaw<Row[]>`${base}
        SELECT "vehicleId", km, "onTrip", rate, rank FROM t WHERE ${where}
        ORDER BY rank ASC, km ASC NULLS LAST, capacity ASC
        LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`,
      this.prisma.$queryRaw<{ n: bigint }[]>`${base} SELECT count(*)::bigint AS n FROM t WHERE ${where}`,
    ]);

    const vehicles = await this.prisma.vehicle.findMany({
      where: { id: { in: rows.map((r) => r.vehicleId) } },
      include: { driver: { include: { user: { select: { name: true } }, routes: true } } },
    });
    const byId = new Map(vehicles.map((v) => [v.id, v]));
    const ranks: Availability[] = ['AVAILABLE', 'AVAILABLE_LATER', 'ON_TRIP', 'OFFLINE'];

    const items = rows.flatMap((r): TruckSearchResult[] => {
      const v = byId.get(r.vehicleId);
      if (!v) return [];
      const d = v.driver;
      const rate = Number(r.rate);
      return [
        {
          vehicleId: v.id,
          registrationNumber: v.registrationNumber,
          truckType: v.truckType,
          capacityTonnes: Number(v.capacityTonnes),
          make: v.make,
          model: v.model,
          photoUrl: mediaPath(v.photoKey),
          driver: { id: d.id, name: d.user.name ?? 'Driver', rating: d.rating == null ? null : Number(d.rating), completedTrips: d.completedTrips, verified: true },
          availability: ranks[Number(r.rank)] ?? 'OFFLINE',
          availableFrom: d.availableFrom && d.availableFrom > today ? dateOnly(d.availableFrom) : null,
          currentCity: d.currentCity ?? d.baseCity,
          currentState: d.currentState ?? d.baseState,
          distanceKm: r.km == null ? null : Math.round(Number(r.km) * 1.3),
          ratePerKm: rate,
          estimatedFreight: tripKm ? estimateFreight(v.truckType as TruckType, tripKm, rate) : null,
          preferredRoutes: d.routes.map((rt) => `${rt.fromCity} → ${rt.toCity}`),
          approxLocation: cityPoint(d.currentCity ?? d.baseCity, d.currentState ?? d.baseState),
        },
      ];
    });
    return { items, total: Number(count[0]?.n ?? 0), page: q.page, pageSize: q.pageSize, tripKm };
  }
}

@Controller('trucks')
export class VehicleSearchController {
  constructor(private readonly svc: VehicleSearchService) {}

  @Get('search')
  @Roles('SUPPLIER')
  search(@Query(new ZodPipe(truckSearchQuerySchema)) q: TruckSearchQuery) {
    return this.svc.search(q);
  }
}

@Module({ controllers: [VehicleSearchController], providers: [VehicleSearchService] })
export class VehicleSearchModule {}
