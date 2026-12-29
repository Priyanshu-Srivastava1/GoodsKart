import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomInt, randomUUID } from 'node:crypto';
import { decodePolyline, formatINR, haversineKm, matchingTruckTypes, nearestCity, roadDistanceKm, truckTypeMatches, type Booking, type ReturnLoadsResult, type Load, type LoadForDriver, type LoadInvite, type LoadQuote, type Paginated, type SupplierLoadDetail, type TruckType } from '@goodskart/shared-types';
import type { LoadMarketQuery, PostLoadInput, QuoteInput, ReturnLoadsQuery, SupplierLoadsQuery } from '@goodskart/validation';
import { Prisma } from '../../generated/prisma/client';
import { dateOnly, driverLocation, locate, todayDate } from '../../common/geo';
import { MapsService } from '../maps/maps.service';
import { TrackingService } from '../tracking/tracking.service';
import { IMAGE_TYPES, safeFileName, type UploadedFileLike } from '../../common/media';
import { TRUCK_TYPE_FITS } from '../../common/truck-match';
import { sha256 } from '../../common/crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../documents/storage.service';
import { bookingInclude, toBooking } from '../users/mappers';
import { driverLoadInclude, inviteInclude, loadInclude, quoteInclude, toInvite, toLoad, toLoadForDriver, toQuote } from './load.mappers';

const MAX_PHOTOS = 6;
const MAX_OPEN_LOADS = 50;
const rupees = (paise: number | bigint) => formatINR(Number(paise));
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

type Tx = Prisma.TransactionClient;

@Injectable()
export class LoadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly maps: MapsService,
    private readonly tracking: TrackingService,
  ) {}

  // ------------------------------------------------------------------ helpers

  private lastExpiry = 0;
  /** Loads whose pickup date has passed stop being OPEN. Cheap (indexed); runs at most once a minute. */
  async expireOldLoads() {
    if (Date.now() - this.lastExpiry < 60_000) return;
    this.lastExpiry = Date.now();
    const today = todayDate();
    const expired = await this.prisma.load.findMany({ where: { status: 'OPEN', pickupDate: { lt: today } }, select: { id: true } });
    if (!expired.length) return;
    const ids = expired.map((l) => l.id);
    await this.prisma.$transaction([
      this.prisma.load.updateMany({ where: { id: { in: ids } }, data: { status: 'EXPIRED' } }),
      this.prisma.loadQuote.updateMany({ where: { loadId: { in: ids }, status: 'PENDING' }, data: { status: 'DECLINED' } }),
      this.prisma.loadInvite.updateMany({ where: { loadId: { in: ids }, status: 'PENDING' }, data: { status: 'CANCELLED' } }),
    ]);
  }

  async supplierFor(userId: string) {
    const s = await this.prisma.supplierProfile.findUnique({ where: { userId } });
    if (!s) throw new ForbiddenException({ message: 'Finish your business profile first', code: 'NO_PROFILE' });
    if (s.kycStatus === 'REJECTED') throw new ForbiddenException({ message: 'Your verification was rejected. Fix your details in Profile first.', code: 'KYC_REJECTED' });
    return s;
  }

  async driverFor(userId: string, requireVerified = false) {
    const d = await this.prisma.driverProfile.findUnique({ where: { userId }, include: { user: { select: { name: true } } } });
    if (!d) throw new ForbiddenException({ message: 'Finish your driver profile first', code: 'NO_PROFILE' });
    if (requireVerified && d.kycStatus !== 'VERIFIED') {
      throw new ForbiddenException({ message: 'You can take loads once your documents are verified', code: 'KYC_PENDING' });
    }
    return d;
  }

  private async newCode(prefix: 'GK-L' | 'GK-', tx: Tx | PrismaService = this.prisma) {
    for (let i = 0; i < 5; i++) {
      const code = `${prefix}${randomInt(100000, 999999)}`;
      const taken = prefix === 'GK-L' ? await tx.load.count({ where: { code } }) : await tx.booking.count({ where: { code } });
      if (!taken) return code;
    }
    throw new ConflictException('Please try again');
  }

  private notify(tx: Tx | PrismaService, userId: string, title: string, body: string, type: 'BOOKING' | 'SYSTEM' = 'BOOKING') {
    return tx.notification.create({ data: { userId, type, title, body } });
  }

  /** The truck a driver uses for a load: the one named, else the primary. Must be approved and big enough. */
  private async pickVehicle(driverId: string, load: { weightTonnes: Prisma.Decimal; minCapacityTonnes: Prisma.Decimal; truckType: TruckType | null }, vehicleId?: string) {
    const v = vehicleId
      ? await this.prisma.vehicle.findFirst({ where: { id: vehicleId, driverId } })
      : await this.prisma.vehicle.findFirst({ where: { driverId, status: 'APPROVED' }, orderBy: [{ isPrimary: 'desc' }, { capacityTonnes: 'desc' }] });
    if (!v) throw new BadRequestException({ message: vehicleId ? 'That truck is not yours' : 'Add an approved truck first', code: 'NO_VEHICLE' });
    if (v.status !== 'APPROVED') throw new BadRequestException({ message: `${v.registrationNumber} is not approved yet`, code: 'VEHICLE_PENDING' });
    const need = Math.max(Number(load.weightTonnes), Number(load.minCapacityTonnes));
    if (Number(v.capacityTonnes) < need) throw new BadRequestException({ message: `This load needs a truck of ${need} t or more`, code: 'VEHICLE_TOO_SMALL' });
    if (!truckTypeMatches(load.truckType, v.truckType)) throw new BadRequestException({ message: 'The supplier asked for a different truck type', code: 'VEHICLE_TYPE' });
    return v;
  }

  private async loadOr404(id: string) {
    const l = await this.prisma.load.findUnique({ where: { id }, include: { supplier: { select: { userId: true, businessName: true } } } });
    if (!l) throw new NotFoundException('Load not found');
    return l;
  }

  // ------------------------------------------------------------------ supplier

  async post(userId: string, input: PostLoadInput): Promise<Load> {
    const supplier = await this.supplierFor(userId);
    await this.expireOldLoads();
    if ((await this.prisma.load.count({ where: { supplierId: supplier.id, status: 'OPEN' } })) >= MAX_OPEN_LOADS) {
      throw new BadRequestException({ message: `You can have at most ${MAX_OPEN_LOADS} open loads`, code: 'TOO_MANY_LOADS' });
    }
    const pickup = locate(input.pickupCity, input.pickupState, input.pickupLat, input.pickupLng);
    const drop = locate(input.dropCity, input.dropState, input.dropLat, input.dropLng);
    const dedupeKey = sha256(
      [supplier.id, norm(input.pickupCity), norm(input.pickupAddress), norm(input.dropCity), norm(input.dropAddress), input.pickupDate, norm(input.goodsCategory), input.weightTonnes.toFixed(2)].join('|'),
    );
    const dup = await this.prisma.load.findFirst({ where: { dedupeKey, status: 'OPEN' }, select: { code: true } });
    if (dup) throw new ConflictException({ message: `You already posted this load (${dup.code}). Edit or cancel that one instead.`, code: 'DUPLICATE_LOAD' });
    const minCapacity = input.minCapacityTonnes ?? input.weightTonnes;
    try {
      const row = await this.prisma.load.create({
        data: {
          code: await this.newCode('GK-L'),
          supplierId: supplier.id,
          pickupAddress: input.pickupAddress,
          pickupCity: input.pickupCity,
          pickupState: input.pickupState,
          pickupPincode: input.pickupPincode,
          pickupLat: pickup.lat,
          pickupLng: pickup.lng,
          dropAddress: input.dropAddress,
          dropCity: input.dropCity,
          dropState: input.dropState,
          dropPincode: input.dropPincode,
          dropLat: drop.lat,
          dropLng: drop.lng,
          pickupDate: new Date(`${input.pickupDate}T00:00:00Z`),
          goodsCategory: input.goodsCategory,
          goodsDescription: input.goodsDescription,
          weightTonnes: input.weightTonnes,
          lengthFt: input.lengthFt,
          widthFt: input.widthFt,
          heightFt: input.heightFt,
          truckType: input.truckType,
          minCapacityTonnes: minCapacity,
          loadingInstructions: input.loadingInstructions,
          unloadingInstructions: input.unloadingInstructions,
          distanceKm: (await this.maps.route(pickup, drop)).distanceKm,
          offerPaise: BigInt(input.offerRupees * 100),
          dedupeKey,
        },
        include: loadInclude,
      });
      return toLoad(row);
    } catch (e) {
      // Two identical posts racing past the check above: the partial unique index stops the second.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException({ message: 'You already posted this load.', code: 'DUPLICATE_LOAD' });
      }
      throw e;
    }
  }

  async addPhoto(userId: string, loadId: string, file: UploadedFileLike | undefined): Promise<Load> {
    const supplier = await this.supplierFor(userId);
    const load = await this.prisma.load.findFirst({ where: { id: loadId, supplierId: supplier.id }, include: { _count: { select: { photos: true } } } });
    if (!load) throw new NotFoundException('Load not found');
    if (load.status !== 'OPEN') throw new ConflictException('Photos can only be added while the load is open');
    if (load._count.photos >= MAX_PHOTOS) throw new BadRequestException(`At most ${MAX_PHOTOS} photos per load`);
    if (!file) throw new BadRequestException('Attach a photo');
    const kind = IMAGE_TYPES[file.mimetype];
    if (!kind || !kind.magic(file.buffer)) throw new BadRequestException('Upload a JPG, PNG or WebP photo');
    const storageKey = `loads/${load.id}/${randomUUID()}.${kind.ext}`;
    await this.storage.put(storageKey, file.buffer);
    try {
      await this.prisma.loadPhoto.create({
        data: { loadId: load.id, storageKey, fileName: safeFileName(file.originalname, kind.ext), mimeType: file.mimetype, sizeBytes: file.size },
      });
    } catch (e) {
      await this.storage.remove(storageKey);
      throw e;
    }
    return toLoad(await this.prisma.load.findUniqueOrThrow({ where: { id: load.id }, include: loadInclude }));
  }

  async removePhoto(userId: string, loadId: string, photoId: string) {
    const supplier = await this.supplierFor(userId);
    const photo = await this.prisma.loadPhoto.findFirst({ where: { id: photoId, loadId, load: { supplierId: supplier.id } } });
    if (!photo) throw new NotFoundException('Photo not found');
    await this.prisma.loadPhoto.delete({ where: { id: photo.id } });
    await this.storage.remove(photo.storageKey);
  }

  async mine(userId: string, q: SupplierLoadsQuery): Promise<Paginated<Load>> {
    const supplier = await this.supplierFor(userId);
    await this.expireOldLoads();
    const where: Prisma.LoadWhereInput = {
      supplierId: supplier.id,
      ...(q.status ? { status: q.status } : {}),
      ...(q.search
        ? { OR: [{ code: { contains: q.search, mode: 'insensitive' } }, { pickupCity: { contains: q.search, mode: 'insensitive' } }, { dropCity: { contains: q.search, mode: 'insensitive' } }, { goodsCategory: { contains: q.search, mode: 'insensitive' } }] }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.load.findMany({ where, include: loadInclude, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.prisma.load.count({ where }),
    ]);
    return { items: rows.map(toLoad), total, page: q.page, pageSize: q.pageSize };
  }

  async supplierDetail(userId: string, loadId: string): Promise<SupplierLoadDetail> {
    const supplier = await this.supplierFor(userId);
    const row = await this.prisma.load.findFirst({
      where: { id: loadId, supplierId: supplier.id },
      include: {
        ...loadInclude,
        quotes: { include: quoteInclude, orderBy: [{ status: 'asc' }, { amountPaise: 'asc' }] },
        invites: { include: quoteInclude, orderBy: { createdAt: 'desc' } },
        bookings: { include: bookingInclude, orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    if (!row) throw new NotFoundException('Load not found');
    const booking = row.bookings[0];
    return { ...toLoad(row), quotes: row.quotes.map(toQuote), invites: row.invites.map(toInvite), booking: booking ? toBooking(booking) : null };
  }

  async cancel(userId: string, loadId: string): Promise<Load> {
    const supplier = await this.supplierFor(userId);
    const load = await this.prisma.load.findFirst({ where: { id: loadId, supplierId: supplier.id }, include: { quotes: { where: { status: 'PENDING' }, include: { driver: true } } } });
    if (!load) throw new NotFoundException('Load not found');
    if (load.status !== 'OPEN') throw new ConflictException('Only open loads can be cancelled. Cancel the booking instead.');
    await this.prisma.$transaction([
      this.prisma.load.update({ where: { id: load.id }, data: { status: 'CANCELLED' } }),
      this.prisma.loadQuote.updateMany({ where: { loadId: load.id, status: 'PENDING' }, data: { status: 'DECLINED' } }),
      this.prisma.loadInvite.updateMany({ where: { loadId: load.id, status: 'PENDING' }, data: { status: 'CANCELLED' } }),
      ...load.quotes.map((q) => this.notify(this.prisma, q.driver.userId, `Load ${load.code} was cancelled`, `${load.pickupCity} → ${load.dropCity}: the supplier no longer needs a truck.`)),
    ]);
    return toLoad(await this.prisma.load.findUniqueOrThrow({ where: { id: load.id }, include: loadInclude }));
  }

  /** Supplier accepts a driver's offer: the load is booked, every other offer is declined. */
  async acceptQuote(userId: string, loadId: string, quoteId: string): Promise<SupplierLoadDetail> {
    const supplier = await this.supplierFor(userId);
    await this.prisma.$transaction(async (tx) => {
      const quote = await tx.loadQuote.findFirst({ where: { id: quoteId, loadId, load: { supplierId: supplier.id } }, include: { load: true, driver: true } });
      if (!quote) throw new NotFoundException('Offer not found');
      if (quote.status !== 'PENDING') throw new ConflictException('This offer is no longer open');
      await this.book(tx, quote.load, quote.driverId, quote.vehicleId, quote.amountPaise, quote.id);
    });
    return this.supplierDetail(userId, loadId);
  }

  async declineQuote(userId: string, loadId: string, quoteId: string): Promise<SupplierLoadDetail> {
    const supplier = await this.supplierFor(userId);
    const quote = await this.prisma.loadQuote.findFirst({ where: { id: quoteId, loadId, load: { supplierId: supplier.id } }, include: { load: true, driver: true } });
    if (!quote) throw new NotFoundException('Offer not found');
    if (quote.status !== 'PENDING') throw new ConflictException('This offer is no longer open');
    await this.prisma.$transaction([
      this.prisma.loadQuote.update({ where: { id: quote.id }, data: { status: 'DECLINED' } }),
      this.notify(this.prisma, quote.driver.userId, 'Offer declined', `${quote.load.code} ${quote.load.pickupCity} → ${quote.load.dropCity}: the supplier declined your ${rupees(quote.amountPaise)} offer.`),
    ]);
    return this.supplierDetail(userId, loadId);
  }

  /**
   * Books a load inside a transaction: load → BOOKED, the winning quote → ACCEPTED, other offers declined,
   * pending invites cancelled, a Booking row created, both sides notified.
   */
  private async book(tx: Tx, load: Prisma.LoadGetPayload<object>, driverId: string, vehicleId: string, farePaise: bigint, quoteId: string) {
    // Conditional update = optimistic lock: only one caller can move this load out of OPEN.
    const moved = await tx.load.updateMany({ where: { id: load.id, status: 'OPEN' }, data: { status: 'BOOKED' } });
    if (moved.count !== 1) throw new ConflictException({ message: 'This load has already been booked or closed', code: 'LOAD_CLOSED' });
    const busy = await tx.booking.count({ where: { vehicleId, status: { in: ['ACCEPTED', 'IN_TRANSIT'] }, pickupAt: load.pickupDate } });
    if (busy) throw new ConflictException({ message: 'That truck is already booked for this date', code: 'VEHICLE_BUSY' });
    await tx.loadQuote.update({ where: { id: quoteId }, data: { status: 'ACCEPTED' } });
    const losers = await tx.loadQuote.findMany({ where: { loadId: load.id, status: 'PENDING' }, include: { driver: true } });
    await tx.loadQuote.updateMany({ where: { loadId: load.id, status: 'PENDING' }, data: { status: 'DECLINED' } });
    await tx.loadInvite.updateMany({ where: { loadId: load.id, status: 'PENDING', driverId: { not: driverId } }, data: { status: 'CANCELLED' } });
    // The booked driver's own request is fulfilled, whichever way they got the load (accepting it or a quote).
    await tx.loadInvite.updateMany({ where: { loadId: load.id, status: 'PENDING', driverId }, data: { status: 'ACCEPTED' } });
    const vehicle = await tx.vehicle.findUniqueOrThrow({ where: { id: vehicleId } });
    const booking = await tx.booking.create({
      data: {
        code: await this.newCode('GK-', tx),
        supplierId: load.supplierId,
        driverId,
        vehicleId,
        loadId: load.id,
        pickupAddress: load.pickupAddress,
        pickupCity: load.pickupCity,
        pickupState: load.pickupState,
        pickupLat: load.pickupLat,
        pickupLng: load.pickupLng,
        dropAddress: load.dropAddress,
        dropCity: load.dropCity,
        dropState: load.dropState,
        dropLat: load.dropLat,
        dropLng: load.dropLng,
        goodsType: load.goodsCategory,
        weightTonnes: load.weightTonnes,
        truckType: vehicle.truckType,
        distanceKm: load.distanceKm,
        farePaise,
        status: 'ACCEPTED',
        pickupAt: load.pickupDate,
      },
    });
    const driver = await tx.driverProfile.findUniqueOrThrow({ where: { id: driverId } });
    const supplier = await tx.supplierProfile.findUniqueOrThrow({ where: { id: load.supplierId } });
    await this.notify(tx, driver.userId, `Booked: ${load.pickupCity} → ${load.dropCity}`, `${supplier.businessName} confirmed ${booking.code} at ${rupees(farePaise)}. Pickup on ${dateOnly(load.pickupDate)}.`);
    await this.notify(tx, supplier.userId, `Truck booked for ${load.code}`, `${vehicle.registrationNumber} at ${rupees(farePaise)}. Booking ${booking.code}.`);
    for (const q of losers) {
      await this.notify(tx, q.driver.userId, 'Load booked by another truck', `${load.code} ${load.pickupCity} → ${load.dropCity} has been booked. Keep looking in Loads.`);
    }
    return booking;
  }

  /** Supplier asks a truck found in search to take one of their open loads. */
  async invite(userId: string, loadId: string, vehicleId: string): Promise<SupplierLoadDetail> {
    const supplier = await this.supplierFor(userId);
    const load = await this.prisma.load.findFirst({ where: { id: loadId, supplierId: supplier.id } });
    if (!load) throw new NotFoundException('Load not found');
    if (load.status !== 'OPEN') throw new ConflictException('This load is not open any more');
    const vehicle = await this.prisma.vehicle.findUnique({ where: { id: vehicleId }, include: { driver: true } });
    if (!vehicle || vehicle.status !== 'APPROVED' || vehicle.driver.kycStatus !== 'VERIFIED') throw new NotFoundException('Truck not available');
    await this.pickVehicle(vehicle.driverId, load, vehicle.id);
    const existing = await this.prisma.loadInvite.findUnique({ where: { loadId_driverId: { loadId, driverId: vehicle.driverId } } });
    if (existing && existing.status === 'PENDING') throw new ConflictException({ message: 'You already sent this truck a request for this load', code: 'DUPLICATE_INVITE' });
    await this.prisma.$transaction([
      existing
        ? this.prisma.loadInvite.update({ where: { id: existing.id }, data: { status: 'PENDING', vehicleId, respondedAt: null, createdAt: new Date() } })
        : this.prisma.loadInvite.create({ data: { loadId, driverId: vehicle.driverId, vehicleId } }),
      this.notify(this.prisma, vehicle.driver.userId, `Load request from ${supplier.businessName}`, `${load.pickupCity} → ${load.dropCity}, ${Number(load.weightTonnes)} t on ${dateOnly(load.pickupDate)} for ${rupees(load.offerPaise)}. Open Loads to accept.`),
    ]);
    return this.supplierDetail(userId, loadId);
  }

  // ------------------------------------------------------------------ driver

  /** Load marketplace. Filters + pagination run in PostGIS so "near me" and "nearest first" scale. */
  async market(userId: string, q: LoadMarketQuery): Promise<Paginated<LoadForDriver> & { location: { lat: number; lng: number } | null }> {
    const driver = await this.driverFor(userId);
    await this.expireOldLoads();
    // The browser's GPS position for this search (not stored), else the last location the driver saved.
    const here = q.lat != null && q.lng != null ? { lat: q.lat, lng: q.lng } : await driverLocation(this.prisma, driver.id);
    const conds: Prisma.Sql[] = [
      Prisma.sql`l.status = 'OPEN'`,
      Prisma.sql`l."pickupDate" >= ${todayDate()}::date`,
      Prisma.sql`NOT EXISTS (SELECT 1 FROM "LoadDismissal" d WHERE d."loadId" = l.id AND d."driverId" = ${driver.id}::uuid)`,
    ];
    const ci = (col: string, v?: string) => v && conds.push(Prisma.sql`lower(${Prisma.raw(`l."${col}"`)}) = lower(${v})`);
    ci('pickupCity', q.pickupCity);
    ci('pickupState', q.pickupState);
    ci('dropCity', q.dropCity);
    ci('dropState', q.dropState);
    if (q.truckType) conds.push(Prisma.sql`(l."truckType" IS NULL OR l."truckType"::text IN (${Prisma.join(matchingTruckTypes(q.truckType))}))`);
    if (q.maxWeight) conds.push(Prisma.sql`l."weightTonnes" <= ${q.maxWeight}`);
    if (q.minOfferRupees) conds.push(Prisma.sql`l."offerPaise" >= ${BigInt(q.minOfferRupees * 100)}`);
    if (q.pickupFrom) conds.push(Prisma.sql`l."pickupDate" >= ${q.pickupFrom}::date`);
    if (q.pickupTo) conds.push(Prisma.sql`l."pickupDate" <= ${q.pickupTo}::date`);
    if (q.search) conds.push(Prisma.sql`(l.code ILIKE ${`%${q.search}%`} OR l."goodsCategory" ILIKE ${`%${q.search}%`} OR l."pickupCity" ILIKE ${`%${q.search}%`} OR l."dropCity" ILIKE ${`%${q.search}%`})`);
    if (q.fitsMyTrucks) {
      conds.push(Prisma.sql`EXISTS (SELECT 1 FROM "Vehicle" v WHERE v."driverId" = ${driver.id}::uuid AND v.status = 'APPROVED'
        AND v."capacityTonnes" >= GREATEST(l."weightTonnes", l."minCapacityTonnes") AND ${TRUCK_TYPE_FITS})`);
    }
    const point = here ? Prisma.sql`ST_SetSRID(ST_MakePoint(${here.lng}, ${here.lat}), 4326)::geography` : null;
    if (q.radiusKm) {
      if (!point) throw new BadRequestException({ message: 'Share your location or set your current city in Availability to search near you', code: 'NO_LOCATION' });
      conds.push(Prisma.sql`ST_DWithin(l."pickupPoint", ${point}, ${q.radiusKm * 1000})`);
    }
    const where = Prisma.join(conds, ' AND ');
    const order =
      q.sort === 'nearest' && point
        ? Prisma.sql`ST_Distance(l."pickupPoint", ${point}) ASC`
        : q.sort === 'pickup'
          ? Prisma.sql`l."pickupDate" ASC, l."createdAt" DESC`
          : q.sort === 'offer'
            ? Prisma.sql`l."offerPaise" DESC`
            : Prisma.sql`l."createdAt" DESC`;
    const [ids, count] = await Promise.all([
      this.prisma.$queryRaw<{ id: string }[]>`SELECT l.id FROM "Load" l WHERE ${where} ORDER BY ${order} LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`,
      this.prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*)::bigint AS n FROM "Load" l WHERE ${where}`,
    ]);
    const items = await this.forDriver(driver.id, ids.map((r) => r.id), here);
    return { items, total: Number(count[0]?.n ?? 0), page: q.page, pageSize: q.pageSize, location: here };
  }

  /**
   * Return loads: open loads whose pickup AND drop both lie within `corridorKm` of the driver's way back
   * (from where the current trip ends, or the driver's position, to home or a preferred route's end), in the
   * direction of travel, that one of the driver's approved trucks can carry. The way back is Google's road
   * route when maps are set up, else a straight line (and the screen says so). Runs in PostGIS.
   */
  async returnLoads(userId: string, q: ReturnLoadsQuery): Promise<ReturnLoadsResult> {
    const driver = await this.driverFor(userId);
    await this.expireOldLoads();
    let from: { lat: number; lng: number; label: string };
    if (q.bookingId) {
      const b = await this.prisma.booking.findFirst({ where: { id: q.bookingId, driverId: driver.id }, select: { dropLat: true, dropLng: true, dropCity: true } });
      if (!b) throw new NotFoundException({ message: 'Trip not found', code: 'NOT_FOUND' });
      from = { lat: b.dropLat, lng: b.dropLng, label: b.dropCity };
    } else if (q.fromLat != null && q.fromLng != null) {
      from = { lat: q.fromLat, lng: q.fromLng, label: nearestCity({ lat: q.fromLat, lng: q.fromLng }).city.name };
    } else {
      const here = await driverLocation(this.prisma, driver.id);
      if (!here) throw new BadRequestException({ message: 'Share your location first', code: 'NO_LOCATION' });
      from = { ...here, label: nearestCity(here).city.name };
    }
    let to: { lat: number; lng: number; label: string };
    if (q.routeId) {
      const r = await this.prisma.preferredRoute.findFirst({ where: { id: q.routeId, driverId: driver.id } });
      if (!r) throw new NotFoundException({ message: 'Route not found', code: 'NOT_FOUND' });
      to = { ...locate(r.toCity, r.toState), label: r.toCity };
    } else if (q.toLat != null && q.toLng != null) {
      to = { lat: q.toLat, lng: q.toLng, label: nearestCity({ lat: q.toLat, lng: q.toLng }).city.name };
    } else {
      to = { ...locate(driver.baseCity, driver.baseState), label: driver.baseCity };
    }
    if (haversineKm(from, to) < 15) {
      throw new BadRequestException({ message: `You are already near ${to.label}. Pick another way back.`, code: 'ALREADY_THERE' });
    }

    const route = await this.maps.route(from, to, { polyline: true });
    let pts = route.polyline ? decodePolyline(route.polyline) : [from, to];
    if (pts.length > 400) {
      const step = Math.ceil(pts.length / 400);
      pts = [...pts.filter((_, i) => i % step === 0), pts[pts.length - 1]!];
    }
    if (pts.length < 2) pts = [from, to];
    const wkt = `LINESTRING(${pts.map((p) => `${p.lng.toFixed(6)} ${p.lat.toFixed(6)}`).join(',')})`;
    const meters = q.corridorKm * 1000;
    const rows = await this.prisma.$queryRaw<{ id: string; off_km: number }[]>`
      WITH line AS (SELECT ST_GeomFromText(${wkt}, 4326) AS g)
      SELECT l.id, ST_Distance(l."pickupPoint", line.g::geography) / 1000 AS off_km
      FROM "Load" l, line
      WHERE l.status = 'OPEN'
        AND l."pickupDate" >= ${todayDate()}::date
        AND NOT EXISTS (SELECT 1 FROM "LoadDismissal" d WHERE d."loadId" = l.id AND d."driverId" = ${driver.id}::uuid)
        AND ST_DWithin(l."pickupPoint", line.g::geography, ${meters})
        AND ST_DWithin(l."dropPoint", line.g::geography, ${meters})
        AND ST_LineLocatePoint(line.g, l."pickupPoint"::geometry) < ST_LineLocatePoint(line.g, l."dropPoint"::geometry)
        AND EXISTS (SELECT 1 FROM "Vehicle" v WHERE v."driverId" = ${driver.id}::uuid AND v.status = 'APPROVED'
          AND v."capacityTonnes" >= GREATEST(l."weightTonnes", l."minCapacityTonnes") AND ${TRUCK_TYPE_FITS})
      ORDER BY ST_LineLocatePoint(line.g, l."pickupPoint"::geometry) ASC
      LIMIT ${q.limit}`;
    const off = new Map(rows.map((r) => [r.id, Number(r.off_km)]));
    const loads = await this.forDriver(driver.id, rows.map((r) => r.id), from);
    const direct = roadDistanceKm(from, to);
    return {
      from,
      to,
      corridorKm: q.corridorKm,
      corridor: { polyline: route.polyline, source: route.source, distanceKm: route.distanceKm },
      items: loads.map((l) => ({
        ...l,
        offRouteKm: Math.round(off.get(l.id) ?? 0),
        detourKm: Math.max(0, roadDistanceKm(from, l.pickup) + roadDistanceKm(l.pickup, l.drop) + roadDistanceKm(l.drop, to) - direct),
      })),
    };
  }

  /** Hydrate loads for a driver, keeping the given order. */
  async forDriver(driverId: string, ids: string[], here?: { lat: number; lng: number } | null): Promise<LoadForDriver[]> {
    if (!ids.length) return [];
    const [rows, routes] = await Promise.all([
      this.prisma.load.findMany({ where: { id: { in: ids } }, include: driverLoadInclude(driverId) }),
      this.prisma.preferredRoute.findMany({ where: { driverId } }),
    ]);
    const loc = here === undefined ? await driverLocation(this.prisma, driverId) : here;
    const byId = new Map(rows.map((r) => [r.id, r]));
    return ids
      .map((id) => byId.get(id))
      .filter((r): r is NonNullable<typeof r> => !!r)
      .map((r) => {
        const onRoute = routes.some(
          (rt) => (norm(rt.fromCity) === norm(r.pickupCity) || norm(rt.fromState) === norm(r.pickupState)) && (norm(rt.toCity) === norm(r.dropCity) || norm(rt.toState) === norm(r.dropState)),
        );
        return toLoadForDriver(r, loc ? roadDistanceKm(loc, { lat: r.pickupLat, lng: r.pickupLng }) : null, onRoute);
      });
  }

  async driverDetail(userId: string, loadId: string): Promise<LoadForDriver> {
    const driver = await this.driverFor(userId);
    const [item] = await this.forDriver(driver.id, [loadId]);
    if (!item) throw new NotFoundException('Load not found');
    // Closed loads stay visible only to drivers who were involved.
    if (item.status !== 'OPEN' && !item.myQuote && !item.invite) throw new NotFoundException('This load is no longer available');
    return item;
  }

  private async openLoadForDriver(loadId: string) {
    const load = await this.prisma.load.findUnique({ where: { id: loadId }, include: { supplier: true } });
    if (!load) throw new NotFoundException('Load not found');
    if (load.status !== 'OPEN' || load.pickupDate < todayDate()) throw new ConflictException({ message: 'This load is no longer open', code: 'LOAD_CLOSED' });
    return load;
  }

  /** Quote or accept the supplier's price. One quote per driver per load; resubmitting revises it. */
  async quote(userId: string, loadId: string, input: QuoteInput & { accept?: boolean }): Promise<LoadForDriver> {
    const driver = await this.driverFor(userId, true);
    const load = await this.openLoadForDriver(loadId);
    const vehicle = await this.pickVehicle(driver.id, load, input.vehicleId);
    const amount = input.accept ? load.offerPaise : BigInt(input.amountRupees * 100);
    const kind = amount === load.offerPaise ? 'ACCEPT_OFFER' : 'COUNTER';
    const existing = await this.prisma.loadQuote.findUnique({ where: { loadId_driverId: { loadId, driverId: driver.id } } });
    if (existing?.status === 'ACCEPTED') throw new ConflictException('Your offer was already accepted');

    // A supplier's direct request + driver accepts at the offered price = booked straight away.
    const invite = await this.prisma.loadInvite.findUnique({ where: { loadId_driverId: { loadId, driverId: driver.id } } });
    if (invite?.status === 'PENDING' && kind === 'ACCEPT_OFFER') {
      await this.prisma.$transaction(async (tx) => {
        const q = existing
          ? await tx.loadQuote.update({ where: { id: existing.id }, data: { kind, amountPaise: amount, vehicleId: vehicle.id, message: input.message ?? null, status: 'PENDING' } })
          : await tx.loadQuote.create({ data: { loadId, driverId: driver.id, vehicleId: vehicle.id, kind, amountPaise: amount, message: input.message } });
        await tx.loadInvite.update({ where: { id: invite.id }, data: { status: 'ACCEPTED', respondedAt: new Date() } });
        await this.book(tx, load, driver.id, vehicle.id, amount, q.id);
      });
      return this.driverDetail(userId, loadId);
    }

    await this.prisma.$transaction([
      existing
        ? this.prisma.loadQuote.update({ where: { id: existing.id }, data: { kind, amountPaise: amount, vehicleId: vehicle.id, message: input.message ?? null, status: 'PENDING' } })
        : this.prisma.loadQuote.create({ data: { loadId, driverId: driver.id, vehicleId: vehicle.id, kind, amountPaise: amount, message: input.message } }),
      this.prisma.loadDismissal.deleteMany({ where: { loadId, driverId: driver.id } }),
      this.notify(
        this.prisma,
        load.supplier.userId,
        kind === 'ACCEPT_OFFER' ? `${driver.user.name ?? 'A driver'} accepted your price` : `New offer: ${rupees(amount)}`,
        `${load.code} ${load.pickupCity} → ${load.dropCity}: ${vehicle.registrationNumber} ${kind === 'ACCEPT_OFFER' ? `will carry it for ${rupees(amount)}` : `quoted ${rupees(amount)} (you offered ${rupees(load.offerPaise)})`}. Open the load to confirm.`,
      ),
    ]);
    return this.driverDetail(userId, loadId);
  }

  async withdrawQuote(userId: string, loadId: string): Promise<LoadForDriver> {
    const driver = await this.driverFor(userId);
    const q = await this.prisma.loadQuote.findUnique({ where: { loadId_driverId: { loadId, driverId: driver.id } } });
    if (!q || q.status !== 'PENDING') throw new NotFoundException('No open offer to withdraw');
    await this.prisma.loadQuote.update({ where: { id: q.id }, data: { status: 'WITHDRAWN' } });
    return this.driverDetail(userId, loadId);
  }

  /** "Not interested": hide the load; declines a direct request and withdraws a pending offer. */
  async reject(userId: string, loadId: string) {
    const driver = await this.driverFor(userId);
    const load = await this.loadOr404(loadId);
    const invite = await this.prisma.loadInvite.findUnique({ where: { loadId_driverId: { loadId, driverId: driver.id } } });
    await this.prisma.$transaction([
      this.prisma.loadDismissal.upsert({ where: { driverId_loadId: { driverId: driver.id, loadId } }, create: { driverId: driver.id, loadId }, update: {} }),
      this.prisma.loadQuote.updateMany({ where: { loadId, driverId: driver.id, status: 'PENDING' }, data: { status: 'WITHDRAWN' } }),
      this.prisma.savedLoad.deleteMany({ where: { loadId, driverId: driver.id } }),
      ...(invite?.status === 'PENDING'
        ? [
            this.prisma.loadInvite.update({ where: { id: invite.id }, data: { status: 'REJECTED', respondedAt: new Date() } }),
            this.notify(this.prisma, load.supplier.userId, 'Truck request declined', `${driver.user.name ?? 'The driver'} can't take ${load.code} ${load.pickupCity} → ${load.dropCity}. Try another truck.`),
          ]
        : []),
    ]);
  }

  async undoReject(userId: string, loadId: string) {
    const driver = await this.driverFor(userId);
    await this.prisma.loadDismissal.deleteMany({ where: { loadId, driverId: driver.id } });
  }

  async save(userId: string, loadId: string, saved: boolean) {
    const driver = await this.driverFor(userId);
    await this.loadOr404(loadId);
    if (saved) {
      await this.prisma.savedLoad.upsert({ where: { driverId_loadId: { driverId: driver.id, loadId } }, create: { driverId: driver.id, loadId }, update: {} });
    } else {
      await this.prisma.savedLoad.deleteMany({ where: { driverId: driver.id, loadId } });
    }
    return { saved };
  }

  async saved(userId: string): Promise<LoadForDriver[]> {
    const driver = await this.driverFor(userId);
    const rows = await this.prisma.savedLoad.findMany({ where: { driverId: driver.id }, orderBy: { createdAt: 'desc' }, take: 100 });
    return this.forDriver(driver.id, rows.map((r) => r.loadId));
  }

  async myQuotes(userId: string): Promise<LoadForDriver[]> {
    const driver = await this.driverFor(userId);
    const rows = await this.prisma.loadQuote.findMany({ where: { driverId: driver.id }, orderBy: { updatedAt: 'desc' }, take: 100 });
    return this.forDriver(driver.id, rows.map((r) => r.loadId));
  }

  async requests(userId: string): Promise<LoadInvite[]> {
    const driver = await this.driverFor(userId);
    const rows = await this.prisma.loadInvite.findMany({
      where: { driverId: driver.id, status: 'PENDING', load: { status: 'OPEN' } },
      include: inviteInclude,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toInvite);
  }

  /** Verified drivers can call the supplier about an open load (or one they are booked on). */
  async contact(userId: string, loadId: string) {
    const driver = await this.driverFor(userId, true);
    const load = await this.prisma.load.findUnique({ where: { id: loadId }, include: { supplier: { include: { user: true } }, bookings: { where: { driverId: driver.id } } } });
    if (!load) throw new NotFoundException('Load not found');
    const mine = load.bookings.length > 0;
    if (load.status !== 'OPEN' && !mine) throw new ConflictException('This load is no longer open');
    return { name: load.supplier.user.name ?? load.supplier.businessName, businessName: load.supplier.businessName, phone: load.supplier.user.phone };
  }

  // ------------------------------------------------------------------ bookings for both sides

  async myBookings(userId: string, q: { page: number; pageSize: number; status?: string; scope: 'active' | 'past' | 'all'; trip?: 'started' | 'notStarted' }): Promise<Paginated<Booking>> {
    const [s, d] = await Promise.all([this.prisma.supplierProfile.findUnique({ where: { userId } }), this.prisma.driverProfile.findUnique({ where: { userId } })]);
    if (!s && !d) throw new ForbiddenException({ message: 'Finish your profile first', code: 'NO_PROFILE' });
    const scope: Prisma.BookingWhereInput =
      q.scope === 'active' ? { status: { in: ['REQUESTED', 'ACCEPTED', 'IN_TRANSIT'] } } : q.scope === 'past' ? { status: { in: ['DELIVERED', 'CANCELLED'] } } : {};
    const trip: Prisma.BookingWhereInput = q.trip === 'started' ? { tripStage: { in: ['TO_PICKUP', 'LOADED', 'TO_DROP'] } } : q.trip === 'notStarted' ? { tripStage: 'NOT_STARTED' } : {};
    const where: Prisma.BookingWhereInput = { ...(d ? { driverId: d.id } : { supplierId: s!.id }), ...scope, ...trip, ...(q.status ? { status: q.status as never } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.booking.findMany({ where, include: bookingInclude, orderBy: [{ pickupAt: q.scope === 'active' ? 'asc' : 'desc' }, { createdAt: 'desc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.prisma.booking.count({ where }),
    ]);
    return { items: rows.map(toBooking), total, page: q.page, pageSize: q.pageSize };
  }

  /**
   * Older status endpoint, still used for Cancel. Driver: ACCEPTED → IN_TRANSIT → DELIVERED (skips the Day 5B steps).
   * Either side can cancel until the goods are loaded.
   */
  async updateBooking(userId: string, bookingId: string, status: 'IN_TRANSIT' | 'DELIVERED' | 'CANCELLED', confirmAway = false): Promise<Booking> {
    const b = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: { driver: true, supplier: true } });
    if (!b) throw new NotFoundException('Booking not found');
    const isDriver = b.driver?.userId === userId;
    const isSupplier = b.supplier.userId === userId;
    if (!isDriver && !isSupplier) throw new NotFoundException('Booking not found');
    const allowed =
      (status === 'IN_TRANSIT' && isDriver && b.status === 'ACCEPTED') ||
      (status === 'DELIVERED' && isDriver && b.status === 'IN_TRANSIT') ||
      (status === 'CANCELLED' && b.status === 'ACCEPTED' && (b.tripStage === 'NOT_STARTED' || b.tripStage === 'TO_PICKUP'));
    if (!allowed) throw new ConflictException({ message: `Can't change a ${b.status.toLowerCase().replace('_', ' ')} booking to ${status.toLowerCase().replace('_', ' ')}`, code: 'BAD_TRANSITION' });
    // Same rule as the trip buttons: far from the stop, the driver has to confirm and the supplier is told.
    const away = status === 'CANCELLED' ? null : this.tracking.stopCheck(b, status === 'IN_TRANSIT' ? 'pickup' : 'drop', confirmAway);
    const note = away ? ` ${away}` : '';

    await this.prisma.$transaction(async (tx) => {
      await tx.booking.update({
        where: { id: b.id },
        data: { status, ...this.tracking.stageForStatus(status, new Date()) },
      });
      const route = `${b.code} ${b.pickupCity} → ${b.dropCity}`;
      if (status === 'IN_TRANSIT') await this.notify(tx, b.supplier.userId, 'Goods picked up', `${route} is on the way.${note}`);
      if (status === 'DELIVERED') {
        await tx.driverProfile.update({ where: { id: b.driverId! }, data: { completedTrips: { increment: 1 } } });
        await this.notify(tx, b.supplier.userId, 'Delivered', `${route} was marked delivered by the driver.${note}`);
      }
      if (status === 'CANCELLED') {
        const other = isDriver ? b.supplier.userId : b.driver?.userId;
        if (other) await this.notify(tx, other, 'Booking cancelled', `${route} was cancelled by the ${isDriver ? 'driver' : 'supplier'}.`);
        if (b.loadId) {
          await tx.loadQuote.updateMany({ where: { loadId: b.loadId, status: 'ACCEPTED' }, data: { status: 'WITHDRAWN' } });
          // Driver dropped out: reopen the load for other trucks. Supplier cancelled: the load is cancelled too.
          await tx.load.update({ where: { id: b.loadId }, data: { status: isDriver ? 'OPEN' : 'CANCELLED' } });
        }
      }
    });
    await this.tracking.changed(b.id);
    const row = await this.prisma.booking.findUniqueOrThrow({ where: { id: b.id }, include: bookingInclude });
    return toBooking(row);
  }

  async quotesFor(loadId: string): Promise<LoadQuote[]> {
    const rows = await this.prisma.loadQuote.findMany({ where: { loadId }, include: quoteInclude });
    return rows.map(toQuote);
  }
}
