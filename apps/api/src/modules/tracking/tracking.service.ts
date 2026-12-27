import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { decodePolyline, encodePolyline, formatINR, haversineKm, nearestCity, SNAP_MAX_OFF_M, snapToPath, splitPathAt, TRACKING_STAGES, type Booking, type TrackInfo, type TripAction, type TripRoute, type TripStage } from '@goodskart/shared-types';
import type { BookingLocationInput } from '@goodskart/validation';
import { config } from '../../config/config';
import { setDriverLocation, type LatLng } from '../../common/geo';
import { PrismaService } from '../../prisma/prisma.service';
import { bookingInclude, toBooking } from '../users/mappers';
import { MapsService, type RouteResult } from '../maps/maps.service';

const trackInclude = {
  ...bookingInclude,
  driver: { select: { id: true, userId: true, user: { select: { name: true, phone: true } } } },
  supplier: { select: { userId: true, businessName: true, user: { select: { phone: true } } } },
} as const;

type TrackRow = NonNullable<Awaited<ReturnType<PrismaService['booking']['findUnique']>>> & {
  driver: { id: string; userId: string; user: { name: string | null; phone: string | null } } | null;
  supplier: { userId: string; businessName: string; user: { phone: string | null } };
  vehicle: { registrationNumber: string } | null;
  payments: { status: string }[];
};

/** What stopCheck needs to know about a booking. */
type StopCheckRow = Pick<TrackRow, 'code' | 'pickupLat' | 'pickupLng' | 'dropLat' | 'dropLng' | 'lastLat' | 'lastLng' | 'lastAccuracyM' | 'lastLocationAt'>;

/** Listener the Socket.IO gateway registers, so services can push updates without a circular import. */
export interface TrackingBroadcaster {
  update(bookingId: string, info: TrackInfo): void;
  ended(bookingId: string, info: TrackInfo): void;
}

const isLive = (stage: TripStage) => TRACKING_STAGES.includes(stage);
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/**
 * Driver trip flow and live tracking. Only the booking's supplier and driver can see a trip; the driver's
 * position is shown only between Start Trip and Complete Trip.
 */

/** Only name a city when the truck is really close to it (the table has 67 big cities, not every town). */
function nearLabel(p: { lat: number; lng: number }): string | null {
  const n = nearestCity(p);
  return n.km <= 30 ? n.city.name : null;
}

/** Fixes worse than this (metres) are ignored. */
const MAX_ACCURACY_M = 1500;
/** A truck can't move faster than this between two fixes; faster = bad GPS. */
const MAX_PLAUSIBLE_KMPH = 150;
/** Rough India bounding box (incl. Andaman & Nicobar, Lakshadweep, Ladakh). */
const inIndia = (lat: number, lng: number) => lat >= 6 && lat <= 37.5 && lng >= 68 && lng <= 97.5;
/** "Truck arriving soon" goes to the supplier once per stop, when the ETA first drops to this many minutes. */
const ARRIVING_SOON_MIN = 10;

/** "Goods Loaded" and "Complete Trip" ask the driver to confirm when the truck is further than this from the stop. */
const AT_STOP_KM = 3;
/** Same, when the supplier gave only a city: the pin is the city centre, so anywhere in the city is fine. */
const AT_CITY_KM = 30;
/** A far-away position older than this says nothing about where the truck is now. */
const FIX_FRESH_MS = 15 * 60_000;

/** One decimal under 10 km ("3.4 km"), whole km above. */
const roundKm = (km: number) => (km < 10 ? Math.round(km * 10) / 10 : Math.round(km));

/**
 * Blinkit-style "what is left": the road line to the next stop is worked out at most every
 * MAPS_ETA_REFRESH_SECONDS, but the truck sends a fix every few seconds. Snap each fix onto that line, cut the
 * line at the truck (so the map shows only the road still ahead) and scale distance and time by the part left,
 * so the ETA keeps counting down between route refreshes. A fix far off the line (other road) keeps the plain
 * values until the next refresh.
 */
export function remainingLeg(r: RouteResult, pos: LatLng, ends?: { from: LatLng; to: LatLng }): { distanceKm: number; durationMinutes: number; polyline: string | null } {
  // No road line to measure along (an estimate), or the truck is off it: scale the leg by how much closer the
  // truck is in a straight line since the leg was asked for. Without this the ETA stood still until the next
  // route request (up to 2 minutes or 1 km), and with estimates it did not count down at all near the stop.
  const plain = () => {
    if (!ends) return { distanceKm: r.distanceKm, durationMinutes: r.durationMinutes, polyline: r.polyline };
    const whole = haversineKm(ends.from, ends.to);
    const k = whole > 0.05 ? Math.min(1.5, haversineKm(pos, ends.to) / whole) : 1;
    return { distanceKm: roundKm(r.distanceKm * k), durationMinutes: Math.max(1, Math.round(r.durationMinutes * k)), polyline: r.polyline };
  };
  if (!r.polyline) return plain();
  const path = decodePolyline(r.polyline);
  const s = snapToPath(path, pos);
  if (!s || s.offM > SNAP_MAX_OFF_M) return plain();
  const total = s.alongM + s.leftM;
  const k = total > 0 ? s.leftM / total : 1;
  // Short legs come with the full road shape, so their measured length is exact; long ones are simplified, so
  // scale the provider's distance instead.
  const km = r.distanceKm < 20 ? s.leftM / 1000 : r.distanceKm * k;
  return { distanceKm: roundKm(km), durationMinutes: Math.max(1, Math.round(r.durationMinutes * k)), polyline: encodePolyline(splitPathAt(path, s).left) };
}

@Injectable()
export class TrackingService {
  private readonly log = new Logger('Tracking');
  private broadcaster: TrackingBroadcaster | null = null;
  /** Last traffic-aware ETA per booking (Google is asked again after MAPS_ETA_REFRESH_SECONDS or 1 km of movement). */
  private readonly legs = new Map<string, { at: number; from: LatLng; target: 'pickup' | 'drop'; r: RouteResult }>();
  /** When each live trip last pushed a position to the supplier (TRACKING_MIN_INTERVAL_SECONDS apart). */
  private readonly lastBroadcast = new Map<string, number>();
  /** Stops ("bookingId:phase") the supplier was already told the truck is arriving at. */
  private readonly arrivingSent = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly maps: MapsService,
  ) {}

  setBroadcaster(b: TrackingBroadcaster) {
    this.broadcaster = b;
  }

  /** The booking, if the user is its supplier or driver. 404 otherwise (no hint that it exists). */
  async forParty(userId: string, bookingId: string): Promise<{ row: TrackRow; role: 'DRIVER' | 'SUPPLIER' }> {
    const row = (await this.prisma.booking.findUnique({ where: { id: bookingId }, include: trackInclude })) as TrackRow | null;
    if (!row) throw new NotFoundException('Booking not found');
    if (row.driver?.userId === userId) return { row, role: 'DRIVER' };
    if (row.supplier.userId === userId) return { row, role: 'SUPPLIER' };
    throw new NotFoundException('Booking not found');
  }

  async track(userId: string, bookingId: string): Promise<TrackInfo> {
    const { row } = await this.forParty(userId, bookingId);
    return this.info(row);
  }

  /** Pickup → drop route: from the maps provider once (stored), or an estimate. */
  private async mainRoute(row: TrackRow): Promise<TripRoute> {
    // A stored road route is reused; a stored free route is upgraded once Google is switched on.
    const stored = row.routeSource === 'google' || (row.routeSource === 'road' && this.maps.config.provider !== 'google');
    if (stored && row.routeDistanceM != null && row.routeDurationS != null) {
      return { distanceKm: Math.round(row.routeDistanceM / 1000), durationMinutes: Math.round(row.routeDurationS / 60), polyline: row.routePolyline, source: row.routeSource as 'google' | 'road' };
    }
    const r = await this.maps.route({ lat: row.pickupLat, lng: row.pickupLng }, { lat: row.dropLat, lng: row.dropLng }, { polyline: true });
    if (r.source !== 'estimate') {
      await this.prisma.booking.update({
        where: { id: row.id },
        data: { routeSource: r.source, routeDistanceM: r.distanceKm * 1000, routeDurationS: r.durationMinutes * 60, routePolyline: r.polyline, routeComputedAt: new Date() },
      });
    }
    return r;
  }

  /** Route from the truck to its next stop, and where it was asked from (remainingLeg scales it to the truck). */
  private async leg(row: TrackRow, from: LatLng, target: 'pickup' | 'drop'): Promise<{ r: RouteResult; from: LatLng; to: LatLng }> {
    const to = target === 'pickup' ? { lat: row.pickupLat, lng: row.pickupLng } : { lat: row.dropLat, lng: row.dropLng };
    const prev = this.legs.get(row.id);
    const fresh = prev && prev.target === target && Date.now() - prev.at < config.maps.etaRefreshSeconds * 1000 && haversineKm(prev.from, from) < 1;
    if (fresh) return { r: prev.r, from: prev.from, to };
    const r = await this.maps.route(from, to, { live: true, polyline: true });
    // The free router allows about one call a second and sometimes fails. Then keep the last road line to this
    // stop (remainingLeg scales it to the truck) instead of dropping to a straight-line guess for minutes.
    if (r.source === 'estimate' && prev && prev.target === target && prev.r.polyline && Date.now() - prev.at < 15 * 60_000) return { r: prev.r, from: prev.from, to };
    this.legs.set(row.id, { at: Date.now(), from, target, r });
    return { r, from, to };
  }

  async info(row: TrackRow): Promise<TrackInfo> {
    const base: Booking = toBooking(row as never);
    const live = isLive(row.tripStage) && (row.status === 'ACCEPTED' || row.status === 'IN_TRANSIT');
    const pos = live && row.lastLat != null && row.lastLng != null ? { lat: row.lastLat, lng: row.lastLng } : null;
    const phase: TrackInfo['phase'] =
      row.status === 'DELIVERED' || row.status === 'CANCELLED' || row.tripStage === 'COMPLETED' ? 'DONE' : row.tripStage === 'NOT_STARTED' || row.tripStage === 'TO_PICKUP' ? 'TO_PICKUP' : 'TO_DROP';
    const route = await this.mainRoute(row);
    let left: { distanceKm: number; durationMinutes: number; polyline: string | null; source: RouteResult['source'] } | null = null;
    if (phase !== 'DONE' && pos) {
      const l = await this.leg(row, pos, phase === 'TO_PICKUP' ? 'pickup' : 'drop');
      left = { ...remainingLeg(l.r, pos, l), source: l.r.source };
    } else if (row.tripStage === 'LOADED') left = route; // at pickup, no fix yet: the whole route is left
    return {
      bookingId: row.id,
      code: row.code,
      status: row.status,
      stage: row.tripStage,
      pickup: base.pickup,
      drop: base.drop,
      truck: pos
        ? { ...pos, nearCity: nearLabel(pos), updatedAt: iso(row.lastLocationAt), heading: row.lastHeading, speedKmph: row.lastSpeedKmph, accuracyM: row.lastAccuracyM }
        : null,
      phase,
      distanceLeftKm: left?.distanceKm ?? null,
      etaMinutes: left?.durationMinutes ?? null,
      etaSource: left?.source ?? null,
      etaAt: left ? new Date(Date.now() + left.durationMinutes * 60_000).toISOString() : null,
      route,
      // Truck → next stop. Once loaded with no fix yet, the whole route is the line left.
      legPolyline: pos ? (left?.polyline ?? null) : row.tripStage === 'LOADED' ? route.polyline : null,
      driver: { name: row.driver?.user.name ?? null, phone: row.driver?.user.phone ?? null, vehicleNumber: base.vehicleNumber, truckType: base.truckType ?? null },
      supplier: { name: row.supplier.businessName, phone: row.supplier.user.phone },
      tracking: { live, startedAt: iso(row.tripStartedAt), endedAt: row.tripStage === 'COMPLETED' ? iso(row.deliveredAt) : null },
      timeline: { startedAt: iso(row.tripStartedAt), loadedAt: iso(row.pickedUpAt), deliveryStartedAt: iso(row.deliveryStartedAt), deliveredAt: iso(row.deliveredAt) },
    };
  }

  /** Push the current state to everyone watching; ends the room when tracking is over. */
  async changed(bookingId: string) {
    if (!this.broadcaster) return;
    const row = (await this.prisma.booking.findUnique({ where: { id: bookingId }, include: trackInclude })) as TrackRow | null;
    if (!row) return;
    const info = await this.info(row);
    const finished = row.tripStage === 'COMPLETED' || row.status === 'CANCELLED' || row.status === 'DELIVERED';
    if (!finished) this.broadcaster.update(bookingId, info);
    else {
      this.legs.delete(bookingId);
      this.lastBroadcast.delete(bookingId);
      this.arrivingSent.delete(`${bookingId}:TO_PICKUP`);
      this.arrivingSent.delete(`${bookingId}:TO_DROP`);
      this.broadcaster.ended(bookingId, info);
    }
  }

  private notify(userId: string, title: string, body: string) {
    return this.prisma.notification.create({ data: { userId, type: 'BOOKING', title, body } });
  }

  /**
   * Is the truck at the stop? GPS can be wrong or missing, so this never blocks a driver for good: it answers
   * 409 (TRUCK_FAR with the distance, or LOCATION_UNKNOWN) until the driver confirms, and then returns a
   * sentence for the supplier. Returns null when the truck was last seen at the stop.
   */
  stopCheck(b: StopCheckRow, stop: 'pickup' | 'drop', confirmed: boolean): string | null {
    const to = stop === 'pickup' ? { lat: b.pickupLat, lng: b.pickupLng } : { lat: b.dropLat, lng: b.dropLng };
    const point = `${stop} point`;
    const seen = b.lastLat != null && b.lastLng != null && b.lastLocationAt ? { lat: b.lastLat, lng: b.lastLng, at: b.lastLocationAt.getTime() } : null;
    // The phone may be wrong by its own accuracy: give the driver the benefit of it.
    const km = seen ? Math.max(0, haversineKm(seen, to) - (b.lastAccuracyM ?? 0) / 1000) : null;
    const cityOnly = haversineKm(nearestCity(to).city, to) < 0.2;
    if (km != null && km <= (cityOnly ? AT_CITY_KM : AT_STOP_KM)) return null;
    if (km == null || Date.now() - seen!.at > FIX_FRESH_MS) {
      if (!confirmed) throw new ConflictException({ message: `We can't see where your truck is now. Turn on location, or confirm that you are at the ${point}.`, code: 'LOCATION_UNKNOWN' });
      return `The phone was not sending its location, so we could not check that the truck was at the ${point}.`;
    }
    const away = roundKm(km);
    if (!confirmed) throw new ConflictException({ message: `Your truck is ${away} km from the ${point}.`, code: 'TRUCK_FAR', details: { km: away } });
    this.log.warn(`${b.code}: driver confirmed the ${stop} step ${away} km away`);
    return `The truck was ${away} km from the ${point} at that time.`;
  }

  /** Driver buttons: Start Trip → Goods Loaded → Start Delivery → Complete Trip. */
  async act(userId: string, bookingId: string, action: TripAction, confirmAway = false): Promise<TrackInfo> {
    const { row, role } = await this.forParty(userId, bookingId);
    if (role !== 'DRIVER') throw new ForbiddenException({ message: 'Only the driver can change the trip', code: 'DRIVER_ONLY' });
    const now = new Date();
    const route = `${row.code} ${row.pickupCity} → ${row.dropCity}`;
    const bad = () => new ConflictException({ message: 'This step is not available now. Pull down to refresh.', code: 'BAD_TRIP_STEP' });
    // Each update is conditional on the current stage, so a double tap can't skip a step.
    const move = async (from: TripStage, data: Record<string, unknown>) => {
      const n = await this.prisma.booking.updateMany({ where: { id: row.id, tripStage: from, status: { in: ['ACCEPTED', 'IN_TRANSIT'] } }, data });
      if (n.count !== 1) throw bad();
    };
    switch (action) {
      case 'START': {
        if (row.status !== 'ACCEPTED') throw bad();
        const other = await this.prisma.booking.findFirst({ where: { driverId: row.driverId, id: { not: row.id }, tripStage: { in: [...TRACKING_STAGES] }, status: { in: ['ACCEPTED', 'IN_TRANSIT'] } }, select: { code: true } });
        if (other) throw new ConflictException({ message: `Finish trip ${other.code} first`, code: 'OTHER_TRIP_ACTIVE' });
        await move('NOT_STARTED', { tripStage: 'TO_PICKUP', tripStartedAt: now });
        await this.notify(row.supplier.userId, 'Driver is on the way to pickup', `${route}: you can now see the truck live.`);
        break;
      }
      case 'LOADED': {
        if (row.tripStage !== 'TO_PICKUP') throw bad();
        const away = this.stopCheck(row, 'pickup', confirmAway);
        await move('TO_PICKUP', { tripStage: 'LOADED', pickedUpAt: now });
        await this.notify(row.supplier.userId, 'Goods loaded', `${route}: the driver has loaded the goods.${away ? ` ${away} Call the driver if this looks wrong.` : ''}`);
        break;
      }
      case 'START_DELIVERY':
        await move('LOADED', { tripStage: 'TO_DROP', status: 'IN_TRANSIT', deliveryStartedAt: now });
        await this.notify(row.supplier.userId, 'Goods on the way', `${route} is on the way to the drop point.`);
        break;
      case 'COMPLETE': {
        if (row.tripStage !== 'TO_DROP') throw bad();
        const away = this.stopCheck(row, 'drop', confirmAway);
        await move('TO_DROP', { tripStage: 'COMPLETED', status: 'DELIVERED', deliveredAt: now });
        await this.prisma.driverProfile.update({ where: { id: row.driverId! }, data: { completedTrips: { increment: 1 } } });
        await this.notify(row.supplier.userId, 'Delivered', `${route} was marked delivered by the driver. Fare ${formatINR(Number(row.farePaise))}.${away ? ` ${away} Call the driver if the goods have not arrived.` : ''}`);
        break;
      }
    }
    await this.changed(row.id);
    return this.track(userId, bookingId);
  }

  /**
   * One GPS fix from the driver's phone (Socket.IO or HTTP). Refused once the trip is over, so the app stops.
   * Returns whether it should be broadcast (fixes closer than TRACKING_MIN_INTERVAL_SECONDS are stored only).
   */
  async recordLocation(userId: string, bookingId: string, p: BookingLocationInput): Promise<{ info: TrackInfo; broadcast: boolean } | { stale: true }> {
    const row = (await this.prisma.booking.findUnique({ where: { id: bookingId }, include: trackInclude })) as TrackRow | null;
    if (!row || row.driver?.userId !== userId) throw new NotFoundException('Booking not found');
    if (!isLive(row.tripStage) || (row.status !== 'ACCEPTED' && row.status !== 'IN_TRANSIT')) {
      throw new ConflictException({ message: 'Tracking is off for this trip', code: 'TRACKING_OFF' });
    }
    const at = p.at ? new Date(p.at) : new Date();
    const now = Date.now();
    // Phone clocks drift; never store a time in the future, and drop fixes older than the last one (queued background fixes).
    const when = new Date(Math.min(at.getTime(), now));
    if (row.lastLocationAt && when <= row.lastLocationAt) return { stale: true };
    // Sanity checks: a very coarse fix (Wi-Fi/cell guess) or an impossible jump would make the truck hop around
    // on the supplier's map. Keep the last good position instead.
    if (p.accuracyM != null && p.accuracyM > MAX_ACCURACY_M) return { stale: true };
    // GoodsKart runs in India only: a fix outside India (or 0,0 from a broken GPS) is bad data, not a position.
    if (!inIndia(p.lat, p.lng)) {
      this.log.warn(`Ignored GPS fix outside India on ${row.code}`);
      return { stale: true };
    }
    if (row.lastLat != null && row.lastLng != null && row.lastLocationAt) {
      const km = haversineKm({ lat: row.lastLat, lng: row.lastLng }, { lat: p.lat, lng: p.lng });
      const hours = (when.getTime() - row.lastLocationAt.getTime()) / 3_600_000;
      if (km > 2 && hours > 0 && km / hours > MAX_PLAUSIBLE_KMPH) {
        this.log.warn(`Ignored GPS jump on ${row.code}: ${km.toFixed(1)} km in ${(hours * 60).toFixed(1)} min`);
        return { stale: true };
      }
    }
    // Compare with the last *broadcast*, not the last stored fix: a browser sends a fix every second or two, so
    // "time since the previous fix" was always under the limit and the supplier's map never moved.
    const lastSent = this.lastBroadcast.get(row.id) ?? 0;
    const broadcast = now - lastSent >= config.tracking.minIntervalSeconds * 1000;
    const data = { lastLat: p.lat, lastLng: p.lng, lastAccuracyM: p.accuracyM ?? null, lastHeading: p.heading != null && p.heading >= 0 ? p.heading : null, lastSpeedKmph: p.speedKmph ?? null, lastLocationAt: when };
    const n = await this.prisma.booking.updateMany({ where: { id: row.id, OR: [{ lastLocationAt: null }, { lastLocationAt: { lt: when } }] }, data });
    if (n.count !== 1) return { stale: true };
    await setDriverLocation(this.prisma, row.driver.id, { lat: p.lat, lng: p.lng });
    const info = await this.info({ ...row, ...data });
    await this.arrivingSoon(row, info);
    if (broadcast) {
      this.lastBroadcast.set(row.id, now);
      this.broadcaster?.update(row.id, info);
    }
    return { info, broadcast };
  }

  /** Tell the supplier once per stop when the truck is about ARRIVING_SOON_MIN minutes away (like Blinkit's "arriving soon"). */
  private async arrivingSoon(row: TrackRow, info: TrackInfo) {
    if (info.phase === 'DONE' || info.etaMinutes == null || info.etaMinutes > ARRIVING_SOON_MIN || info.etaSource === 'estimate') return;
    // Going to pickup only counts once the driver is on the way (not while loading).
    if (info.phase === 'TO_PICKUP' && row.tripStage !== 'TO_PICKUP') return;
    const key = `${row.id}:${info.phase}`;
    if (this.arrivingSent.has(key)) return;
    this.arrivingSent.add(key);
    const route = `${row.code} ${row.pickupCity} → ${row.dropCity}`;
    const n = info.etaMinutes;
    const when = n <= 1 ? 'about a minute away' : `about ${n} min away`;
    await (info.phase === 'TO_PICKUP'
      ? this.notify(row.supplier.userId, 'Truck arriving at pickup', `${route}: the truck is ${when} from the pickup point. Keep the goods ready.`)
      : this.notify(row.supplier.userId, 'Truck arriving soon', `${route}: the truck is ${when} from the drop point.`));
  }

  /** Legacy status endpoint (PATCH /bookings/:id/status) kept working: maps old statuses onto trip stages. */
  stageForStatus(status: 'IN_TRANSIT' | 'DELIVERED' | 'CANCELLED', now: Date) {
    if (status === 'IN_TRANSIT') return { tripStage: 'TO_DROP' as const, tripStartedAt: now, pickedUpAt: now, deliveryStartedAt: now };
    if (status === 'DELIVERED') return { tripStage: 'COMPLETED' as const, deliveredAt: now };
    return {};
  }

  logDebug(msg: string) {
    this.log.debug(msg);
  }
}
