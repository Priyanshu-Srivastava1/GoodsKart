import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  hasRcEvidence,
  PARIVAHAN_SOURCE,
  type AdminDocumentReviewRow,
  type AdminVehicleReviewRow,
  type AdminVerificationLogRow,
  type BulkApproveResult,
  type DriverLicenceStatus,
  type LicenceRegistryDetails,
  type Paginated,
  type Vehicle,
  type VehicleRegistryDetails,
} from '@goodskart/shared-types';
import type {
  AdminDocumentQueueQuery,
  AdminVehicleQueueQuery,
  LicenceRecordCheckInput,
  VehicleRecordCheckInput,
  VehicleReviewInput,
  VerificationLogQuery,
} from '@goodskart/validation';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { personaRole, toDocument, toVehicle } from '../users/mappers';
import { logInclude, logVerification, storedFields, toLogEntry } from './verification-log';
import { truckReasons } from './auto-approve';
import { toLicenceStatus } from './verification.service';

/** Same rule as hasRcEvidence, as a database filter. */
export const withEvidence: Prisma.VehicleWhereInput = {
  OR: [{ registryCheck: 'MATCHED', registrySource: { not: PARIVAHAN_SOURCE } }, { documents: { some: { type: 'VEHICLE_RC', status: { not: 'REJECTED' } } } }],
};
const json = (d: object | null) => (d ? (d as Prisma.InputJsonValue) : Prisma.DbNull);
const numberChanged = () => new ConflictException({ message: 'The driver has changed this number. Refresh the page and check the new one.', code: 'NUMBER_CHANGED' });
const assertCheckable = (check: string, source: string | null) => {
  if (check === 'MATCHED' && source !== PARIVAHAN_SOURCE) {
    throw new ConflictException({ message: 'The driver already shared this record themselves. There is nothing to add.', code: 'ALREADY_MATCHED' });
  }
};

const contains = (q: string) => ({ contains: q, mode: 'insensitive' as const });

@Injectable()
export class AdminVerificationService {
  constructor(private readonly prisma: PrismaService) {}

  /** Trucks by admin status (default: waiting for a decision), oldest first so nothing waits forever. */
  async vehicles(q: AdminVehicleQueueQuery): Promise<Paginated<AdminVehicleReviewRow>> {
    const s = q.search?.trim();
    const where: Prisma.VehicleWhereInput = {
      status: q.status,
      ...(q.evidence === 'ready' ? { AND: [withEvidence] } : q.evidence === 'missing' ? { NOT: withEvidence } : {}),
      ...(s
        ? {
            OR: [
              { registrationNumber: contains(s.replace(/[\s-]/g, '')) },
              { driver: { user: { name: contains(s) } } },
              { driver: { user: { phone: { contains: s.replace(/\D/g, '') || s } } } },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.vehicle.count({ where }),
      this.prisma.vehicle.findMany({
        where,
        include: { driver: { include: { user: { select: { id: true, name: true, phone: true } } } }, documents: { where: { type: 'VEHICLE_RC' }, orderBy: { createdAt: 'desc' } } },
        orderBy: q.status === 'PENDING' ? { createdAt: 'asc' } : { reviewedAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    const lastChecks = await this.prisma.verificationLog.findMany({
      where: { vehicleId: { in: rows.map((r) => r.id) }, action: 'CHECK_RESULT' },
      include: logInclude,
      orderBy: { createdAt: 'desc' },
    });
    return {
      items: rows.map((v) => ({
        vehicle: toVehicle(v),
        driver: {
          userId: v.driver.user.id,
          name: v.driver.user.name ?? '',
          phone: v.driver.user.phone ?? '',
          kycStatus: v.driver.kycStatus,
          licenceNumber: v.driver.licenseNumber,
          dlRegistryCheck: v.driver.dlRegistryCheck,
        },
        rcDocuments: v.documents.map(toDocument),
        lastCheck: (() => {
          const l = lastChecks.find((c) => c.vehicleId === v.id);
          return l ? toLogEntry(l) : null;
        })(),
        autoReasons:
          v.status === 'PENDING' && v.registryCheck === 'MATCHED' && v.registrySource !== PARIVAHAN_SOURCE
            ? truckReasons({ ...v, capacityTonnes: Number(v.capacityTonnes) }, v.driver)
            : [],
      })),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  /**
   * Approve or reject one truck. Approval needs evidence: an RC document that is not rejected,
   * or a matched government record. A rejection always has a reason, which the driver sees.
   */
  async reviewVehicle(reviewerId: string, id: string, input: VehicleReviewInput): Promise<Vehicle> {
    const v = await this.prisma.vehicle.findUnique({ where: { id }, include: { driver: true, documents: { where: { type: 'VEHICLE_RC' } } } });
    if (!v) throw new NotFoundException('Vehicle not found');
    const approve = input.status === 'APPROVED';
    if (approve && !hasRcEvidence(v, v.documents)) {
      throw new BadRequestException({ message: 'There is no RC to check. Ask the driver to upload the RC first.', code: 'NO_RC_EVIDENCE' });
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.vehicle.update({
        where: { id },
        data: { status: input.status, reviewNote: approve ? null : (input.note ?? null), reviewedAt: new Date(), reviewedById: reviewerId },
      });
      // The truck was approved on its RC, so the RC does not wait for a second approval.
      if (approve) await tx.document.updateMany({ where: { vehicleId: id, type: 'VEHICLE_RC', status: 'PENDING' }, data: { status: 'APPROVED', reviewedAt: new Date(), reviewedById: reviewerId } });
      await logVerification(tx, {
        userId: v.driver.userId,
        kind: 'VEHICLE_RC',
        action: approve ? 'ADMIN_APPROVED' : 'ADMIN_REJECTED',
        subject: v.registrationNumber,
        vehicleId: id,
        detail: input.note ?? null,
        actorId: reviewerId,
      });
      await tx.notification.create({
        data: {
          userId: v.driver.userId,
          type: 'KYC',
          title: approve ? `Truck ${v.registrationNumber} approved` : `Truck ${v.registrationNumber} needs attention`,
          body: approve ? 'Your truck is verified. It now shows in truck search.' : (input.note ?? 'Please check the RC and upload it again.'),
        },
      });
      return u;
    });
    return toVehicle(updated);
  }

  /** Approve several waiting trucks. Each one follows the same rules and gets its own history entry. */
  async approveVehicles(reviewerId: string, ids: string[]): Promise<BulkApproveResult> {
    const out: BulkApproveResult = { approved: 0, skipped: [] };
    const rows = await this.prisma.vehicle.findMany({ where: { id: { in: ids } }, include: { documents: { where: { type: 'VEHICLE_RC' } } } });
    for (const v of rows) {
      const reason = v.status !== 'PENDING' ? 'Already decided' : hasRcEvidence(v, v.documents) ? null : 'No RC uploaded';
      if (reason) {
        out.skipped.push({ registrationNumber: v.registrationNumber, reason });
        continue;
      }
      await this.reviewVehicle(reviewerId, v.id, { status: 'APPROVED', note: undefined });
      out.approved++;
    }
    return out;
  }

  /**
   * Store what the admin saw on the Parivahan website. Like every record check it never approves the truck,
   * and it does not replace a record the driver fetched themselves (DigiLocker).
   */
  async recordVehicleCheck(adminId: string, id: string, input: VehicleRecordCheckInput): Promise<Vehicle> {
    const v = await this.prisma.vehicle.findUnique({ where: { id }, include: { driver: true } });
    if (!v) throw new NotFoundException('Vehicle not found');
    assertCheckable(v.registryCheck, v.registrySource);
    const details: VehicleRegistryDetails | null =
      input.result === 'MATCHED'
        ? {
            registrationNumber: v.registrationNumber,
            registrationDate: null,
            vehicleClass: null,
            vehicleCategory: null,
            manufacturer: null,
            model: null,
            fuelType: null,
            registrationStatus: input.registrationStatus ?? null,
            insuranceValidUpto: input.insuranceValidUpto ?? null,
            fitnessValidUpto: input.fitnessValidUpto ?? null,
            permitType: null,
            permitValidUpto: null,
            fullNameMatches: null,
          }
        : null;
    return this.prisma.$transaction(async (tx) => {
      // The number in the filter also covers a driver who changes it while this request runs.
      const { count } = await tx.vehicle.updateMany({
        where: { id, registrationNumber: input.registrationNumber },
        data: { registryCheck: input.result, registrySource: PARIVAHAN_SOURCE, registryCheckedAt: new Date(), registryDetails: json(details) },
      });
      if (!count) throw numberChanged();
      await logVerification(tx, {
        userId: v.driver.userId,
        kind: 'VEHICLE_RC',
        action: 'CHECK_RESULT',
        subject: input.registrationNumber,
        vehicleId: id,
        provider: PARIVAHAN_SOURCE,
        result: input.result,
        detail: input.note ?? 'Looked up on the Parivahan website',
        fields: storedFields(details),
        actorId: adminId,
      });
      return toVehicle(await tx.vehicle.findUniqueOrThrow({ where: { id } }));
    });
  }

  /** Same for a driving licence. Never changes the driver's KYC status. */
  async recordLicenceCheck(adminId: string, userId: string, input: LicenceRecordCheckInput): Promise<DriverLicenceStatus> {
    const d = await this.prisma.driverProfile.findUnique({ where: { userId } });
    if (!d) throw new NotFoundException('Driver not found');
    assertCheckable(d.dlRegistryCheck, d.dlRegistrySource);
    const details: LicenceRegistryDetails | null =
      input.result === 'MATCHED'
        ? {
            licenceNumber: d.licenseNumber,
            status: input.status ?? null,
            issueDate: null,
            validFrom: null,
            validUpto: input.validUpto ?? null,
            transportValidUpto: input.transportValidUpto ?? null,
            classes: [],
            issuingAuthority: null,
            // The website masks part of the name, so the admin compares it by eye and picks MISMATCH if it differs.
            nameMatches: null,
            fullNameMatches: null,
          }
        : null;
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.driverProfile.updateMany({
        where: { userId, licenseNumber: input.licenceNumber },
        data: { dlRegistryCheck: input.result, dlRegistrySource: PARIVAHAN_SOURCE, dlRegistryCheckedAt: new Date(), dlRegistryDetails: json(details) },
      });
      if (!count) throw numberChanged();
      await logVerification(tx, {
        userId,
        kind: 'DRIVING_LICENCE',
        action: 'CHECK_RESULT',
        subject: input.licenceNumber,
        provider: PARIVAHAN_SOURCE,
        result: input.result,
        detail: input.note ?? 'Looked up on the Parivahan website',
        fields: storedFields(details),
        actorId: adminId,
      });
    });
    const [fresh, docs] = await Promise.all([
      this.prisma.driverProfile.findUniqueOrThrow({ where: { userId } }),
      this.prisma.document.findMany({ where: { userId, type: 'DRIVING_LICENCE' }, orderBy: { createdAt: 'desc' } }),
    ]);
    return toLicenceStatus(fresh, docs);
  }

  /** Documents by status (default: rejected) with who rejected them and why. */
  async documents(q: AdminDocumentQueueQuery): Promise<Paginated<AdminDocumentReviewRow>> {
    const s = q.search?.trim();
    const where: Prisma.DocumentWhereInput = {
      status: q.status,
      ...(q.type ? { type: q.type } : {}),
      ...(s
        ? {
            OR: [
              { number: contains(s) },
              { user: { name: contains(s) } },
              { user: { phone: { contains: s.replace(/\D/g, '') || s } } },
              { vehicle: { registrationNumber: contains(s.replace(/[\s-]/g, '')) } },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.document.count({ where }),
      this.prisma.document.findMany({
        where,
        include: {
          user: { select: { id: true, name: true, phone: true, roles: true } },
          vehicle: { select: { registrationNumber: true } },
          reviewedBy: { select: { name: true, email: true } },
        },
        orderBy: q.status === 'PENDING' ? { createdAt: 'asc' } : { reviewedAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    return {
      items: rows.map((d) => {
        const role = personaRole(d.user.roles.map((r) => r.role));
        return {
          document: toDocument(d),
          owner: { userId: d.user.id, name: d.user.name ?? '', phone: d.user.phone, role: role === 'DRIVER' || role === 'SUPPLIER' ? role : null },
          vehicleNumber: d.vehicle?.registrationNumber ?? null,
          reviewerName: d.reviewedBy ? (d.reviewedBy.name ?? d.reviewedBy.email) : null,
        };
      }),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  /** The audit trail across all drivers, newest first. */
  async history(q: VerificationLogQuery): Promise<Paginated<AdminVerificationLogRow>> {
    const s = q.search?.trim();
    const where: Prisma.VerificationLogWhereInput = {
      ...(q.kind ? { kind: q.kind } : {}),
      ...(q.action ? { action: q.action } : {}),
      ...(q.result ? { result: q.result } : {}),
      ...(s
        ? { OR: [{ subject: contains(s.replace(/[\s-]/g, '')) }, { user: { name: contains(s) } }, { user: { phone: { contains: s.replace(/\D/g, '') || s } } }] }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.verificationLog.count({ where }),
      this.prisma.verificationLog.findMany({
        where,
        include: { ...logInclude, user: { select: { id: true, name: true, phone: true } } },
        // Consent and check start are often written in the same millisecond: then the step order (the enum's
        // order: consent, start, result, ...) decides, so the admin history never shows a check before its consent.
        orderBy: [{ createdAt: 'desc' }, { action: 'desc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    return {
      items: rows.map((l) => ({ ...toLogEntry(l), user: { id: l.user.id, name: l.user.name ?? '', phone: l.user.phone } })),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }
}
