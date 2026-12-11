import { nearestCity } from '@goodskart/shared-types';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { DriverAvailability, DriverEarnings, PreferredRoute } from '@goodskart/shared-types';
import type { AvailabilityInput, PreferredRouteInput } from '@goodskart/validation';
import { dateOnly, locate, setDriverLocation, todayDate } from '../../common/geo';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { TrackingService } from '../tracking/tracking.service';

const MAX_ROUTES = 10;
const ACTIVE = ['ACCEPTED', 'IN_TRANSIT'] as const;

/** Start of today / this week (Monday) / this month in IST, as UTC instants. */
function istStarts() {
  const IST = 5.5 * 3600_000;
  const nowIst = new Date(Date.now() + IST);
  const day = new Date(Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate()) - IST);
  const dow = (nowIst.getUTCDay() + 6) % 7; // Monday = 0
  const week = new Date(day.getTime() - dow * 86_400_000);
  const month = new Date(Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), 1) - IST);
  return { day, week, month };
}

@Injectable()
export class AvailabilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tracking: TrackingService,
  ) {}

  private async driver(userId: string) {
    const d = await this.prisma.driverProfile.findUnique({ where: { userId } });
    if (!d) throw new ForbiddenException({ message: 'Finish your driver profile first', code: 'NO_PROFILE' });
    return d;
  }

  async get(userId: string): Promise<DriverAvailability> {
    const d = await this.driver(userId);
    const onTrip = (await this.prisma.booking.count({ where: { driverId: d.id, status: 'IN_TRANSIT' } })) > 0;
    return {
      isOnline: d.isOnline,
      onTrip,
      currentCity: d.currentCity ?? d.baseCity,
      currentState: d.currentState ?? d.baseState,
      availableFrom: d.availableFrom && d.availableFrom > todayDate() ? dateOnly(d.availableFrom) : null,
      ratePerKm: d.ratePerKmPaise,
    };
  }

  async update(userId: string, input: AvailabilityInput): Promise<DriverAvailability> {
    const d = await this.driver(userId);
    const data: Prisma.DriverProfileUpdateInput = {};
    if (input.currentCity && input.currentState) {
      const p = locate(input.currentCity, input.currentState, input.lat, input.lng);
      data.currentCity = input.currentCity;
      data.currentState = input.currentState;
      await setDriverLocation(this.prisma, d.id, p);
    } else if (input.lat !== undefined && input.lng !== undefined) {
      // Phone GPS: store the exact point, and show the nearest known city as "current city".
      await setDriverLocation(this.prisma, d.id, { lat: input.lat, lng: input.lng });
      // Older app versions share GPS this way during a trip: count it as a tracking fix for the live trip.
      const live = await this.prisma.booking.findFirst({ where: { driverId: d.id, status: { in: [...ACTIVE] }, tripStage: { in: ['TO_PICKUP', 'LOADED', 'TO_DROP'] } }, select: { id: true } });
      if (live) await this.tracking.recordLocation(userId, live.id, { lat: input.lat, lng: input.lng });
      const near = nearestCity({ lat: input.lat, lng: input.lng });
      data.currentCity = near.city.name;
      data.currentState = near.city.state;
    }
    if (input.availableFrom !== undefined) {
      if (input.availableFrom && input.availableFrom < dateOnly(todayDate())) throw new BadRequestException({ message: 'Pick today or a later date', code: 'PAST_DATE' });
      data.availableFrom = input.availableFrom ? new Date(`${input.availableFrom}T00:00:00Z`) : null;
    }
    if (input.ratePerKm !== undefined) data.ratePerKmPaise = input.ratePerKm == null ? null : Math.round(input.ratePerKm * 100);
    if (Object.keys(data).length) await this.prisma.driverProfile.update({ where: { id: d.id }, data });
    return this.get(userId);
  }

  async routes(userId: string): Promise<PreferredRoute[]> {
    const d = await this.driver(userId);
    const rows = await this.prisma.preferredRoute.findMany({ where: { driverId: d.id }, orderBy: { createdAt: 'asc' } });
    return rows.map(({ id, fromCity, fromState, toCity, toState }) => ({ id, fromCity, fromState, toCity, toState }));
  }

  async addRoute(userId: string, input: PreferredRouteInput): Promise<PreferredRoute[]> {
    const d = await this.driver(userId);
    if ((await this.prisma.preferredRoute.count({ where: { driverId: d.id } })) >= MAX_ROUTES) {
      throw new BadRequestException(`You can save up to ${MAX_ROUTES} routes`);
    }
    try {
      await this.prisma.preferredRoute.create({ data: { driverId: d.id, ...input } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new BadRequestException({ message: 'You already saved this route', code: 'DUPLICATE_ROUTE' });
      throw e;
    }
    return this.routes(userId);
  }

  async removeRoute(userId: string, id: string) {
    const d = await this.driver(userId);
    const r = await this.prisma.preferredRoute.deleteMany({ where: { id, driverId: d.id } });
    if (!r.count) throw new NotFoundException('Route not found');
  }

  async earnings(userId: string): Promise<DriverEarnings> {
    const d = await this.driver(userId);
    const { day, week, month } = istStarts();
    const sum = (from?: Date) =>
      this.prisma.booking.aggregate({ where: { driverId: d.id, status: 'DELIVERED', ...(from ? { deliveredAt: { gte: from } } : {}) }, _sum: { farePaise: true } });
    const [t, w, m, all, trips] = await Promise.all([
      sum(day),
      sum(week),
      sum(month),
      sum(),
      this.prisma.booking.count({ where: { driverId: d.id, status: 'DELIVERED', deliveredAt: { gte: month } } }),
    ]);
    const n = (a: { _sum: { farePaise: bigint | null } }) => Number(a._sum.farePaise ?? 0);
    return { today: n(t), thisWeek: n(w), thisMonth: n(m), total: n(all), tripsThisMonth: trips };
  }

  async activeTripCount(driverId: string) {
    return this.prisma.booking.count({ where: { driverId, status: { in: [...ACTIVE] } } });
  }
}

