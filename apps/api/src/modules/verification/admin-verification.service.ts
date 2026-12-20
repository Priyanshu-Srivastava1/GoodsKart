import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { AdminDocumentReviewRow, AdminVehicleReviewRow, AdminVerificationLogRow, Paginated, Vehicle } from '@goodskart/shared-types';
import type { AdminDocumentQueueQuery, AdminVehicleQueueQuery, VehicleReviewInput, VerificationLogQuery } from '@goodskart/validation';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { personaRole, toDocument, toVehicle } from '../users/mappers';
import { logInclude, logVerification, toLogEntry } from './verification-log';

const contains = (q: string) => ({ contains: q, mode: 'insensitive' as const });

@Injectable()
export class AdminVerificationService {
  constructor(private readonly prisma: PrismaService) {}

  /** Trucks by admin status (default: waiting for a decision), oldest first so nothing waits forever. */
  async vehicles(q: AdminVehicleQueueQuery): Promise<Paginated<AdminVehicleReviewRow>> {
    const s = q.search?.trim();
    const where: Prisma.VehicleWhereInput = {
      status: q.status,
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
    if (approve && v.registryCheck !== 'MATCHED' && !v.documents.some((d) => d.status !== 'REJECTED')) {
      throw new BadRequestException({ message: 'There is no RC to check. Ask the driver to upload the RC first.', code: 'NO_RC_EVIDENCE' });
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.vehicle.update({
        where: { id },
        data: { status: input.status, reviewNote: approve ? null : (input.note ?? null), reviewedAt: new Date(), reviewedById: reviewerId },
      });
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
