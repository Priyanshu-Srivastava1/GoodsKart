import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { hasLicenceEvidence, hasRcEvidence, type AdminOverviewStats, type AdminUserDetail, type DocumentRecord, type Load, type Paginated } from '@goodskart/shared-types';
import { loadInclude, toLoad } from '../loads/load.mappers';
import {
  bookingListQuerySchema,
  documentReviewSchema,
  kycReviewSchema,
  peopleListQuerySchema,
  supplierLoadsQuerySchema,
  type SupplierLoadsQuery,
  type BookingListQuery,
  type DocumentReviewInput,
  type KycReviewInput,
  type PeopleListQuery,
} from '@goodskart/validation';
import { CurrentUser, Roles, type AuthUser } from '../../common/auth';
import { ZodPipe } from '../../common/zod.pipe';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { logInclude, logVerification, toLogEntry } from '../verification/verification-log';
import { withEvidence } from '../verification/admin-verification.service';
import { toLicenceStatus } from '../verification/verification.service';
import {
  bookingInclude,
  driverHasProof,
  meInclude,
  proofDocs,
  supplierHasProof,
  toAddress,
  toBooking,
  toDocument,
  toDriverProfile,
  toSupplierProfile,
  toUser,
  toVehicle,
} from '../users/mappers';

const contains = (q: string) => ({ contains: q, mode: 'insensitive' as const });

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(): Promise<AdminOverviewStats> {
    const d = new Date();
    const monthStart = new Date(d.getFullYear(), d.getMonth(), 1);
    const [totalBookings, activeTrips, onlineDrivers, totalDrivers, totalSuppliers, pendingDrivers, pendingSuppliers, pendingDocuments, gmv] =
      await Promise.all([
        this.prisma.booking.count(),
        this.prisma.booking.count({ where: { status: { in: ['ACCEPTED', 'IN_TRANSIT'] } } }),
        this.prisma.driverProfile.count({ where: { isOnline: true } }),
        this.prisma.driverProfile.count(),
        this.prisma.supplierProfile.count(),
        // Only what someone can decide now: without a licence (drivers), or a GSTIN or document (suppliers), we are waiting for the user.
        this.prisma.driverProfile.count({ where: { kycStatus: 'SUBMITTED', ...driverHasProof } }),
        this.prisma.supplierProfile.count({ where: { kycStatus: 'SUBMITTED', ...supplierHasProof } }),
        this.prisma.document.count({ where: { status: 'PENDING' } }),
        this.prisma.booking.aggregate({ where: { createdAt: { gte: monthStart }, status: { not: 'CANCELLED' } }, _sum: { farePaise: true } }),
      ]);
    const [openLoads, pendingOffers, pendingVehicles] = await Promise.all([
      this.prisma.load.count({ where: { status: 'OPEN' } }),
      this.prisma.loadQuote.count({ where: { status: 'PENDING', load: { status: 'OPEN' } } }),
      this.prisma.vehicle.count({ where: { status: 'PENDING', ...withEvidence } }),
    ]);
    return {
      totalBookings,
      activeTrips,
      onlineDrivers,
      totalDrivers,
      totalSuppliers,
      pendingKyc: pendingDrivers + pendingSuppliers,
      pendingDocuments,
      pendingVehicles,
      gmvThisMonth: Number(gmv._sum.farePaise ?? 0),
      openLoads,
      pendingOffers,
    };
  }

  async loads(q: SupplierLoadsQuery): Promise<Paginated<Load>> {
    const where: Prisma.LoadWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.search
        ? { OR: [{ code: contains(q.search) }, { pickupCity: contains(q.search) }, { dropCity: contains(q.search) }, { goodsCategory: contains(q.search) }, { supplier: { businessName: contains(q.search) } }] }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.load.count({ where }),
      this.prisma.load.findMany({ where, include: loadInclude, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
    ]);
    return { items: rows.map(toLoad), total, page: q.page, pageSize: q.pageSize };
  }

  async bookings(q: BookingListQuery): Promise<Paginated<ReturnType<typeof toBooking>>> {
    const where: Prisma.BookingWhereInput = {
      status: q.status,
      ...(q.search
        ? {
            OR: [
              { code: contains(q.search) },
              { pickupCity: contains(q.search) },
              { dropCity: contains(q.search) },
              { supplier: { businessName: contains(q.search) } },
              { driver: { user: { name: contains(q.search) } } },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.booking.count({ where }),
      this.prisma.booking.findMany({ where, include: bookingInclude, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
    ]);
    return { items: rows.map(toBooking), total, page: q.page, pageSize: q.pageSize };
  }

  async drivers(q: PeopleListQuery) {
    const where: Prisma.DriverProfileWhereInput = {
      kycStatus: q.kycStatus,
      ...(q.search
        ? {
            OR: [
              { user: { name: contains(q.search) } },
              { user: { phone: { contains: q.search.replace(/\D/g, '') || q.search } } },
              { licenseNumber: contains(q.search) },
              { baseCity: contains(q.search) },
              { vehicles: { some: { registrationNumber: contains(q.search.replace(/[\s-]/g, '')) } } },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.driverProfile.count({ where }),
      this.prisma.driverProfile.findMany({
        where,
        include: { vehicles: true, user: { select: { name: true, phone: true, documents: proofDocs } } },
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    return { items: rows.map((d) => toDriverProfile(d, d.user)), total, page: q.page, pageSize: q.pageSize };
  }

  async suppliers(q: PeopleListQuery) {
    const where: Prisma.SupplierProfileWhereInput = {
      kycStatus: q.kycStatus,
      ...(q.search
        ? {
            OR: [
              { businessName: contains(q.search) },
              { gstin: contains(q.search) },
              { user: { name: contains(q.search) } },
              { user: { phone: { contains: q.search.replace(/\D/g, '') || q.search } } },
              { user: { addresses: { some: { city: contains(q.search) } } } },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.supplierProfile.count({ where }),
      this.prisma.supplierProfile.findMany({
        where,
        include: {
          _count: { select: { bookings: true } },
          user: { select: { name: true, phone: true, documents: proofDocs, addresses: { where: { isDefault: true }, take: 1 } } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    return { items: rows.map((s) => toSupplierProfile(s, s.user, s.user.addresses[0])), total, page: q.page, pageSize: q.pageSize };
  }

  async user(id: string): Promise<AdminUserDetail> {
    const u = await this.prisma.user.findUnique({
      where: { id },
      include: {
        ...meInclude,
        addresses: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] },
        documents: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!u) throw new NotFoundException('User not found');
    const defaultAddress = u.addresses.find((a) => a.isDefault);
    const history = await this.prisma.verificationLog.findMany({ where: { userId: id }, include: logInclude, orderBy: { createdAt: 'desc' }, take: 50 });
    return {
      user: toUser({ ...u, addresses: defaultAddress ? [defaultAddress] : [] }),
      supplierProfile: u.supplier ? toSupplierProfile(u.supplier, u, defaultAddress) : null,
      driverProfile: u.driver ? toDriverProfile(u.driver, u) : null,
      vehicles: (u.driver?.vehicles ?? []).map(toVehicle),
      addresses: u.addresses.map((a) => toAddress(a)),
      documents: u.documents.map(toDocument),
      licence: u.driver ? toLicenceStatus(u.driver, u.documents.filter((d) => d.type === 'DRIVING_LICENCE')) : null,
      verificationHistory: history.map(toLogEntry),
    };
  }

  /**
   * Approve or reject a driver's/supplier's KYC. A driver needs a driving licence to look at (an upload that is not
   * rejected, or a DigiLocker record). Approving a driver also approves pending trucks that have RC evidence.
   */
  async reviewKyc(reviewerId: string, id: string, input: KycReviewInput): Promise<AdminUserDetail> {
    const u = await this.prisma.user.findUnique({ where: { id }, include: { driver: { include: { vehicles: { where: { status: 'PENDING' }, include: { documents: { where: { type: 'VEHICLE_RC' } } } } } }, supplier: true, documents: { where: { type: 'DRIVING_LICENCE' } } } });
    // Verifying a driver also approves their pending trucks, but only trucks with evidence (an RC upload or a matched record).
    const ready = (u?.driver?.vehicles ?? []).filter((v) => hasRcEvidence(v, v.documents));
    if (!u || (!u.driver && !u.supplier)) throw new NotFoundException('This user has no profile to review');
    const data = { kycStatus: input.status, kycNote: input.note ?? null, kycReviewedAt: new Date() };
    const approved = input.status === 'VERIFIED';
    if (approved && u.driver && !hasLicenceEvidence({ registryCheck: u.driver.dlRegistryCheck, registrySource: u.driver.dlRegistrySource }, u.documents)) {
      throw new BadRequestException({ message: 'There is no driving licence to check. Ask the driver to upload it first.', code: 'NO_LICENCE_EVIDENCE' });
    }
    await this.prisma.$transaction([
      ...(u.driver
        ? [
            this.prisma.driverProfile.update({ where: { id: u.driver.id }, data: { ...data, ...(approved ? {} : { isOnline: false }) } }),
            ...(approved
              ? [
                  this.prisma.vehicle.updateMany({ where: { id: { in: ready.map((v) => v.id) } }, data: { status: 'APPROVED', reviewNote: null, reviewedAt: new Date(), reviewedById: reviewerId } }),
                  // The files behind this decision do not wait for a second approval.
                  this.prisma.document.updateMany({
                    where: { userId: id, status: 'PENDING', OR: [{ type: 'DRIVING_LICENCE' }, { type: 'VEHICLE_RC', vehicleId: { in: ready.map((v) => v.id) } }] },
                    data: { status: 'APPROVED', reviewedAt: new Date(), reviewedById: reviewerId },
                  }),
                  ...ready.map((v) =>
                    logVerification(this.prisma, { userId: id, kind: 'VEHICLE_RC', action: 'ADMIN_APPROVED', subject: v.registrationNumber, vehicleId: v.id, actorId: reviewerId, detail: 'Approved with the driver' }),
                  ),
                ]
              : []),
            logVerification(this.prisma, {
              userId: id,
              kind: 'DRIVING_LICENCE',
              action: approved ? 'ADMIN_APPROVED' : 'ADMIN_REJECTED',
              subject: u.driver.licenseNumber,
              actorId: reviewerId,
              detail: input.note ?? (approved ? 'Driver verified' : null),
            }),
          ]
        : []),
      ...(u.supplier ? [this.prisma.supplierProfile.update({ where: { id: u.supplier.id }, data })] : []),
      this.prisma.notification.create({
        data: {
          userId: id,
          type: 'KYC',
          title: approved ? 'You are verified' : 'Verification needs attention',
          body: approved
            ? u.driver
              ? 'Your documents are approved. Go online to start receiving loads.'
              : 'Your business is verified. You can now book trucks.'
            : (input.note ?? 'Some details did not match. Please check your documents and resubmit.'),
        },
      }),
    ]);
    return this.user(id);
  }

  async reviewDocument(reviewerId: string, id: string, input: DocumentReviewInput): Promise<DocumentRecord> {
    const doc = await this.prisma.document.findUnique({ where: { id }, include: { vehicle: true, user: { include: { driver: true } } } });
    if (!doc) throw new NotFoundException('Document not found');
    const kind = doc.type === 'VEHICLE_RC' ? 'VEHICLE_RC' : doc.type === 'DRIVING_LICENCE' ? 'DRIVING_LICENCE' : null;
    const subject = kind === 'VEHICLE_RC' ? (doc.vehicle?.registrationNumber ?? doc.number ?? '') : (doc.user.driver?.licenseNumber ?? doc.number ?? '');
    const [updated] = await this.prisma.$transaction([
      this.prisma.document.update({
        where: { id },
        data: { status: input.status, reviewNote: input.note ?? null, reviewedById: reviewerId, reviewedAt: new Date() },
      }),
      ...(input.status === 'REJECTED'
        ? [
            this.prisma.notification.create({
              data: { userId: doc.userId, type: 'KYC', title: 'A document was rejected', body: input.note ?? 'Please upload a clearer copy.' },
            }),
          ]
        : []),
      ...(kind
        ? [
            logVerification(this.prisma, {
              userId: doc.userId,
              kind,
              action: input.status === 'APPROVED' ? 'ADMIN_APPROVED' : 'ADMIN_REJECTED',
              subject,
              vehicleId: doc.vehicleId,
              documentId: doc.id,
              actorId: reviewerId,
              detail: input.note ?? 'Document approved',
            }),
          ]
        : []),
    ]);
    return toDocument(updated);
  }
}

@Controller('admin')
@Roles('ADMIN')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('overview')
  overview() {
    return this.admin.overview();
  }

  @Get('bookings')
  bookings(@Query(new ZodPipe(bookingListQuerySchema)) q: BookingListQuery) {
    return this.admin.bookings(q);
  }

  /** Every load posted on the marketplace (newest first). */
  @Get('loads')
  loads(@Query(new ZodPipe(supplierLoadsQuerySchema)) q: SupplierLoadsQuery) {
    return this.admin.loads(q);
  }

  @Get('drivers')
  drivers(@Query(new ZodPipe(peopleListQuerySchema)) q: PeopleListQuery) {
    return this.admin.drivers(q);
  }

  @Get('suppliers')
  suppliers(@Query(new ZodPipe(peopleListQuerySchema)) q: PeopleListQuery) {
    return this.admin.suppliers(q);
  }

  @Get('users/:id')
  user(@Param('id', ParseUUIDPipe) id: string) {
    return this.admin.user(id);
  }

  @Patch('users/:id/kyc')
  reviewKyc(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(kycReviewSchema)) body: KycReviewInput) {
    return this.admin.reviewKyc(u.sub, id, body);
  }

  @Patch('documents/:id')
  reviewDocument(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(documentReviewSchema)) body: DocumentReviewInput) {
    return this.admin.reviewDocument(u.sub, id, body);
  }
}

@Module({ controllers: [AdminController], providers: [AdminService] })
export class AdminModule {}
