import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import {
  VERIFICATION_CONSENT_VERSION,
  type DriverLicenceStatus,
  type LicenceRegistryDetails,
  type RegistryCheck,
  type VerificationConfig,
  type VerificationKind,
  type VerificationSessionStatus,
  type VerificationStartResult,
} from '@goodskart/shared-types';
import type { LicenceUpdateInput, VerificationConsentInput } from '@goodskart/validation';
import { config } from '../../config/config';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { toDocument, toVehicle } from '../users/mappers';
import { licenceReasons, truckReasons } from './auto-approve';
import { createProvider, notConfigured, type CheckOutcome, type CheckSubject, type VerificationProvider } from './providers';
import { logVerification, storedFields } from './verification-log';

export interface ClientMeta {
  ip?: string;
  userAgent?: string;
}

const b64url = (b: Buffer) => b.toString('base64url');

@Injectable()
export class VerificationService {
  /** Resolved once at start-up from env. Null = not configured: everything goes to manual review. */
  private readonly provider: VerificationProvider | null = createProvider();

  constructor(private readonly prisma: PrismaService) {}

  config(): VerificationConfig {
    const p = this.provider;
    return {
      provider: p?.id ?? 'none',
      providerLabel: p?.label ?? null,
      configured: !!p,
      mode: p?.mode ?? null,
      supports: p?.supports ?? [],
      consentVersion: VERIFICATION_CONSENT_VERSION,
      autoApprove: !!p && config.verification.autoApprove,
    };
  }

  // ------------------------------------------------------------------ driver: start a check

  async verifyVehicle(userId: string, vehicleId: string, consent: VerificationConsentInput, meta: ClientMeta): Promise<VerificationStartResult> {
    const v = await this.prisma.vehicle.findFirst({ where: { id: vehicleId, driver: { userId } }, include: { driver: { include: { user: { select: { name: true } } } } } });
    if (!v) throw new NotFoundException('Vehicle not found');
    const subject: CheckSubject = { kind: 'VEHICLE_RC', number: v.registrationNumber, accountName: v.driver.user.name };
    const out = await this.start(userId, subject, consent, meta, vehicleId);
    const fresh = await this.prisma.vehicle.findUniqueOrThrow({ where: { id: vehicleId } });
    return { ...out, vehicle: toVehicle(fresh) };
  }

  async verifyLicence(userId: string, consent: VerificationConsentInput, meta: ClientMeta): Promise<VerificationStartResult> {
    const d = await this.prisma.driverProfile.findUnique({ where: { userId }, include: { user: { select: { name: true } } } });
    if (!d) throw new ForbiddenException({ message: 'Create your driver profile first', code: 'NO_PROFILE' });
    const subject: CheckSubject = { kind: 'DRIVING_LICENCE', number: d.licenseNumber, accountName: d.user.name };
    const out = await this.start(userId, subject, consent, meta, null);
    return { ...out, licence: await this.licence(userId) };
  }

  private async start(userId: string, subject: CheckSubject, input: VerificationConsentInput, meta: ClientMeta, vehicleId: string | null) {
    if (input.consentVersion !== VERIFICATION_CONSENT_VERSION) {
      throw new BadRequestException({ message: 'The consent text has changed. Please read it again.', code: 'CONSENT_OUTDATED' });
    }
    await this.rateLimit(userId);

    const consent = await this.prisma.verificationConsent.create({
      data: { userId, kind: subject.kind, subject: subject.number, textVersion: input.consentVersion, lang: input.lang, ip: meta.ip, userAgent: meta.userAgent?.slice(0, 200) },
    });
    const base = { userId, kind: subject.kind, subject: subject.number, vehicleId, ip: meta.ip };
    await logVerification(this.prisma, { ...base, action: 'CONSENT_GIVEN', detail: `Consent ${input.consentVersion} (${input.lang})` });

    const p = this.provider;
    if (!p || !p.supports.includes(subject.kind)) {
      const outcome = notConfigured(subject.kind);
      await this.apply(userId, vehicleId, outcome, null, meta.ip);
      return { result: outcome.result, message: outcome.message };
    }

    await logVerification(this.prisma, { ...base, action: 'CHECK_STARTED', provider: p.id });

    if (p.mode === 'redirect' && p.authorizeUrl) {
      const verifier = b64url(randomBytes(32));
      const challenge = b64url(createHash('sha256').update(verifier).digest());
      const session = await this.prisma.verificationSession.create({
        data: {
          userId,
          kind: subject.kind,
          vehicleId,
          subject: subject.number,
          consentId: consent.id,
          provider: p.id,
          codeVerifier: verifier,
          expiresAt: new Date(Date.now() + config.verification.sessionTtlMinutes * 60_000),
        },
      });
      return { result: 'REDIRECT' as const, message: `Sign in to ${p.label} and allow sharing.`, redirectUrl: p.authorizeUrl(session.id, challenge), sessionId: session.id };
    }

    let outcome: CheckOutcome;
    try {
      outcome = p.check ? await p.check(subject) : notConfigured(subject.kind);
    } catch {
      outcome = { result: 'UNAVAILABLE', kind: subject.kind, code: 'PROVIDER_ERROR', message: 'The record check failed. Upload the document and our team will check it.' };
    }
    await this.apply(userId, vehicleId, outcome, p.id, meta.ip);
    return { result: outcome.result, message: outcome.message };
  }

  /** At most N checks per driver per day: these are paid, consented, logged government lookups. */
  private async rateLimit(userId: string) {
    const since = new Date(Date.now() - 24 * 3600_000);
    const n = await this.prisma.verificationLog.count({ where: { userId, action: 'CONSENT_GIVEN', createdAt: { gte: since } } });
    if (n >= config.verification.maxChecksPerDay) {
      throw new HttpException({ message: 'Too many checks today. Please try again tomorrow, or upload the document.', code: 'CHECK_LIMIT' }, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  /**
   * Store a result. Only the record-check columns change here: a truck's `status` and a driver's
   * `kycStatus` are decided by an admin, or by autoApprove() when every rule passes.
   */
  private async apply(userId: string, vehicleId: string | null, o: CheckOutcome, provider: string | null, ip?: string) {
    const now = new Date();
    const details = o.result === 'MATCHED' ? (o.details as object) : null;
    const json = details ? (details as Prisma.InputJsonValue) : Prisma.DbNull;
    await this.prisma.$transaction(async (tx) => {
      let subject = '';
      if (o.kind === 'VEHICLE_RC' && vehicleId) {
        const v = await tx.vehicle.update({
          where: { id: vehicleId },
          data: { registryCheck: o.result, registrySource: provider, registryCheckedAt: now, registryDetails: json },
        });
        subject = v.registrationNumber;
      } else {
        const d = await tx.driverProfile.update({
          where: { userId },
          data: { dlRegistryCheck: o.result, dlRegistrySource: provider, dlRegistryCheckedAt: now, dlRegistryDetails: json },
        });
        subject = d.licenseNumber;
      }
      await logVerification(tx, {
        userId,
        kind: o.kind,
        action: 'CHECK_RESULT',
        subject,
        vehicleId,
        provider,
        result: o.result,
        detail: 'code' in o ? `${o.code}: ${o.message}` : o.message,
        fields: storedFields(details),
        ip,
      });
    });
  }

  /**
   * After a driver shares a record from DigiLocker: verify the driver and approve their waiting trucks when every
   * rule in auto-approve.ts passes. An admin's rejection is never overruled. Returns what to tell the driver.
   */
  private async autoApprove(userId: string, kind: VerificationKind, vehicleId: string | null): Promise<string | null> {
    if (!config.verification.autoApprove) return null;
    return this.prisma.$transaction(async (tx) => {
      const d = await tx.driverProfile.findUnique({ where: { userId }, include: { user: { select: { name: true } }, vehicles: { where: { status: 'PENDING', reviewNote: null } } } });
      if (!d) return null;
      // The filters repeat what the rules read, so a change made meanwhile (name, number, admin decision) stops the approval.
      const sameLicence = { licenseNumber: d.licenseNumber, dlRegistryCheck: 'MATCHED' as const, user: { name: d.user.name } };
      const licence = licenceReasons(d);
      let verified = d.kycStatus === 'VERIFIED';
      if (!verified && d.kycStatus === 'SUBMITTED' && !d.kycNote && !licence.length) {
        const { count } = await tx.driverProfile.updateMany({ where: { id: d.id, kycStatus: 'SUBMITTED', ...sameLicence }, data: { kycStatus: 'VERIFIED', kycReviewedAt: new Date() } });
        if (count) {
          verified = true;
          await logVerification(tx, { userId, kind: 'DRIVING_LICENCE', action: 'AUTO_APPROVED', subject: d.licenseNumber, provider: 'digilocker', detail: 'Licence is active, not expired and in the driver\'s name' });
          await tx.notification.create({ data: { userId, type: 'KYC', title: 'You are verified', body: 'Your licence matched the government record.' } });
        }
      }
      let approvedThis = false;
      let truck: string[] = [];
      for (const v of d.vehicles) {
        const reasons = truckReasons({ ...v, capacityTonnes: Number(v.capacityTonnes) }, d);
        if (v.id === vehicleId) truck = reasons;
        if (!verified || reasons.length) continue;
        const { count } = await tx.vehicle.updateMany({
          where: { id: v.id, status: 'PENDING', registrationNumber: v.registrationNumber, truckType: v.truckType, capacityTonnes: v.capacityTonnes, registryCheck: 'MATCHED', driver: sameLicence },
          data: { status: 'APPROVED', reviewedAt: new Date(), reviewedById: null },
        });
        if (!count) continue;
        if (v.id === vehicleId) approvedThis = true;
        await logVerification(tx, { userId, kind: 'VEHICLE_RC', action: 'AUTO_APPROVED', subject: v.registrationNumber, vehicleId: v.id, provider: 'digilocker', detail: 'RC and licence match the driver, and nothing has expired' });
        await tx.notification.create({ data: { userId, type: 'KYC', title: `Truck ${v.registrationNumber} approved`, body: 'Your truck is verified. It now shows in truck search.' } });
      }
      if (kind === 'DRIVING_LICENCE') return verified ? 'Your licence is verified.' : licence.length ? `Our team will check it. ${licence[0]}.` : null;
      if (approvedThis) return 'Your truck is approved.';
      return truck.length ? `Our team will check it. ${truck[0]}.` : null;
    });
  }

  // ------------------------------------------------------------------ redirect providers (DigiLocker)

  /** Provider redirected the browser back. Returns where to send the browser next. */
  async complete(state: string, code: string | undefined, error: string | undefined): Promise<{ sessionId: string | null }> {
    const s = /^[0-9a-f-]{36}$/i.test(state) ? await this.prisma.verificationSession.findUnique({ where: { id: state } }) : null;
    if (!s || s.completedAt) return { sessionId: s?.id ?? null };
    const finish = (result: RegistryCheck | null, message: string) =>
      this.prisma.verificationSession.update({ where: { id: s.id }, data: { completedAt: new Date(), result, message, codeVerifier: '' } });

    if (s.expiresAt < new Date()) {
      await finish(null, 'This check took too long. Please start again.');
      return { sessionId: s.id };
    }
    if (error || !code) {
      await finish(null, 'You did not allow sharing, so nothing was checked.');
      await logVerification(this.prisma, { userId: s.userId, kind: s.kind, action: 'CHECK_RESULT', subject: s.subject, vehicleId: s.vehicleId, provider: s.provider, detail: `Driver cancelled on ${s.provider}${error ? ` (${error.slice(0, 40)})` : ''}` });
      return { sessionId: s.id };
    }
    const p = this.provider;
    let outcome: CheckOutcome;
    if (!p || p.id !== s.provider || !p.complete) outcome = notConfigured(s.kind);
    else {
      const user = await this.prisma.user.findUnique({ where: { id: s.userId }, select: { name: true } });
      outcome = await p.complete({ kind: s.kind, number: s.subject, accountName: user?.name ?? null }, code, s.codeVerifier);
    }
    // The number may have been edited while the driver was on DigiLocker: only store if it still matches.
    const stillSame =
      s.kind === 'VEHICLE_RC'
        ? !!(s.vehicleId && (await this.prisma.vehicle.count({ where: { id: s.vehicleId, registrationNumber: s.subject } })))
        : !!(await this.prisma.driverProfile.count({ where: { userId: s.userId, licenseNumber: s.subject } }));
    if (stillSame) await this.apply(s.userId, s.vehicleId, outcome, p?.id ?? null);
    const decided = stillSame && outcome.result === 'MATCHED' ? await this.autoApprove(s.userId, s.kind, s.vehicleId) : null;
    await finish(stillSame ? outcome.result : null, stillSame ? (decided ?? outcome.message) : 'The number was changed during the check. Please check again.');
    return { sessionId: s.id };
  }

  async session(userId: string, id: string): Promise<VerificationSessionStatus> {
    const s = await this.prisma.verificationSession.findFirst({ where: { id, userId } });
    if (!s) throw new NotFoundException('Check not found');
    return { id: s.id, kind: s.kind, done: !!s.completedAt, result: s.result, message: s.message };
  }

  // ------------------------------------------------------------------ licence

  async licence(userId: string): Promise<DriverLicenceStatus> {
    const d = await this.prisma.driverProfile.findUnique({ where: { userId } });
    if (!d) throw new ForbiddenException({ message: 'Create your driver profile first', code: 'NO_PROFILE' });
    const docs = await this.prisma.document.findMany({ where: { userId, type: 'DRIVING_LICENCE' }, orderBy: { createdAt: 'desc' } });
    return toLicenceStatus(d, docs);
  }

  /** Driver corrects their licence number / expiry. Not allowed once an admin has verified them. */
  async updateLicence(userId: string, input: LicenceUpdateInput, meta: ClientMeta): Promise<DriverLicenceStatus> {
    const d = await this.prisma.driverProfile.findUnique({ where: { userId } });
    if (!d) throw new ForbiddenException({ message: 'Create your driver profile first', code: 'NO_PROFILE' });
    if (d.kycStatus === 'VERIFIED' && input.licenseNumber && input.licenseNumber !== d.licenseNumber) {
      throw new ForbiddenException({ message: 'Your licence is already verified. Contact support to change it.', code: 'LICENCE_LOCKED' });
    }
    const changed = !!input.licenseNumber && input.licenseNumber !== d.licenseNumber;
    if (changed && (await this.prisma.driverProfile.count({ where: { licenseNumber: input.licenseNumber, NOT: { id: d.id } } }))) {
      throw new BadRequestException({ message: 'This licence number is already registered', code: 'LICENCE_TAKEN' });
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.driverProfile.update({
        where: { id: d.id },
        data: {
          ...(input.licenseNumber ? { licenseNumber: input.licenseNumber } : {}),
          ...(input.licenseExpiry !== undefined ? { licenseExpiry: input.licenseExpiry ? new Date(`${input.licenseExpiry}T00:00:00Z`) : null } : {}),
          ...(changed
            ? { kycStatus: 'SUBMITTED', kycNote: null, isOnline: false, dlRegistryCheck: 'NOT_CHECKED', dlRegistrySource: null, dlRegistryCheckedAt: null, dlRegistryDetails: Prisma.DbNull }
            : {}),
        },
      });
      // An approval was for the old number.
      if (changed) await tx.document.updateMany({ where: { userId, type: 'DRIVING_LICENCE', status: 'APPROVED' }, data: { status: 'PENDING', reviewedAt: null, reviewedById: null } });
      await logVerification(tx, {
        userId,
        kind: 'DRIVING_LICENCE',
        action: 'DETAILS_CORRECTED',
        subject: input.licenseNumber ?? d.licenseNumber,
        detail: changed ? 'Licence number changed' : 'Licence expiry changed',
        ip: meta.ip,
      });
    });
    return this.licence(userId);
  }
}

export function toLicenceStatus(
  d: { licenseNumber: string; licenseExpiry: Date | null; dlRegistryCheck: RegistryCheck; dlRegistrySource: string | null; dlRegistryCheckedAt: Date | null; dlRegistryDetails: unknown },
  docs: Prisma.DocumentGetPayload<object>[],
): DriverLicenceStatus {
  return {
    licenceNumber: d.licenseNumber,
    licenceExpiry: d.licenseExpiry ? d.licenseExpiry.toISOString().slice(0, 10) : null,
    registryCheck: d.dlRegistryCheck,
    registrySource: d.dlRegistrySource,
    registryCheckedAt: d.dlRegistryCheckedAt?.toISOString() ?? null,
    registryDetails: (d.dlRegistryDetails as LicenceRegistryDetails | null) ?? null,
    documents: docs.map(toDocument),
  };
}

export type { VerificationKind };
