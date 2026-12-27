import { Body, Controller, Get, Injectable, Module, NotFoundException, Put } from '@nestjs/common';
import type { DriverProfile, SupplierProfile } from '@goodskart/shared-types';
import {
  driverProfileSchema,
  supplierProfileSchema,
  type DriverProfileInput,
  type SupplierProfileInput,
} from '@goodskart/validation';
import { CurrentUser, Roles, type AuthUser } from '../../common/auth';
import { ZodPipe } from '../../common/zod.pipe';
import { findCity } from '@goodskart/shared-types';
import { driverLocation, setDriverLocation } from '../../common/geo';
import { PrismaService } from '../../prisma/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import { proofDocs, toDriverProfile, toSupplierProfile } from '../users/mappers';

@Injectable()
export class ProfilesService {
  constructor(private readonly prisma: PrismaService) {}

  async supplier(userId: string): Promise<SupplierProfile> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { supplier: { include: { _count: { select: { bookings: true } } } }, addresses: { where: { isDefault: true }, take: 1 }, documents: proofDocs },
    });
    if (!user.supplier) throw new NotFoundException({ message: 'No business profile yet', code: 'NO_PROFILE' });
    return toSupplierProfile(user.supplier, user, user.addresses[0]);
  }

  /** Create or update. Changing identity fields on a verified profile sends it back for review. */
  async saveSupplier(userId: string, input: SupplierProfileInput): Promise<SupplierProfile> {
    const existing = await this.prisma.supplierProfile.findUnique({ where: { userId } });
    const gstin = input.gstin || null;
    const identityChanged = !!existing && (existing.businessName !== input.businessName || existing.gstin !== gstin);
    const data = { businessName: input.businessName, gstin, goodsCategory: input.goodsCategory };
    if (!existing) {
      await this.prisma.$transaction([
        this.prisma.supplierProfile.create({ data: { userId, ...data, kycStatus: 'SUBMITTED' } }),
        this.prisma.notification.create({
          data: { userId, type: 'KYC', title: 'Business details received', body: 'Upload your GST certificate or PAN in Profile → Documents to get verified faster.' },
        }),
      ]);
    } else {
      await this.prisma.supplierProfile.update({
        where: { userId },
        data: { ...data, ...(identityChanged ? { kycStatus: 'SUBMITTED', kycNote: null } : {}) },
      });
    }
    return this.supplier(userId);
  }

  async driver(userId: string): Promise<DriverProfile> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { driver: { include: { vehicles: true } }, documents: proofDocs } });
    if (!user.driver) throw new NotFoundException({ message: 'No driver profile yet', code: 'NO_PROFILE' });
    return toDriverProfile(user.driver, user);
  }

  async saveDriver(userId: string, input: DriverProfileInput): Promise<DriverProfile> {
    const existing = await this.prisma.driverProfile.findUnique({ where: { userId } });
    const data = {
      licenseNumber: input.licenseNumber,
      licenseExpiry: input.licenseExpiry ? new Date(`${input.licenseExpiry}T00:00:00Z`) : null,
      baseCity: input.baseCity,
      baseState: input.baseState,
    };
    if (!existing) {
      await this.prisma.$transaction([
        this.prisma.driverProfile.create({ data: { userId, ...data, kycStatus: 'SUBMITTED' } }),
        this.prisma.notification.create({
          data: { userId, type: 'KYC', title: 'Details received', body: 'Upload your driving licence and RC in Profile → Documents so we can verify you.' },
        }),
      ]);
    } else {
      const licenceChanged = existing.licenseNumber !== input.licenseNumber;
      await this.prisma.driverProfile.update({
        where: { userId },
        data: {
          ...data,
          ...(licenceChanged
            ? {
                kycStatus: 'SUBMITTED',
                kycNote: null,
                isOnline: false,
                // A new number needs a new record check.
                dlRegistryCheck: 'NOT_CHECKED',
                dlRegistrySource: null,
                dlRegistryCheckedAt: null,
                dlRegistryDetails: Prisma.DbNull,
              }
            : {}),
        },
      });
      // An approval was for the old number.
      if (licenceChanged) await this.prisma.document.updateMany({ where: { userId, type: 'DRIVING_LICENCE', status: 'APPROVED' }, data: { status: 'PENDING', reviewedAt: null, reviewedById: null } });
    }
    // Place a new driver at their base city until they share a current location (used by truck search).
    const saved = await this.prisma.driverProfile.findUniqueOrThrow({ where: { userId } });
    if (!saved.currentCity && !(await driverLocation(this.prisma, saved.id))) {
      const c = findCity(input.baseCity, input.baseState);
      if (c) await setDriverLocation(this.prisma, saved.id, c);
    }
    return this.driver(userId);
  }
}

@Controller('me')
export class ProfilesController {
  constructor(private readonly profiles: ProfilesService) {}

  @Roles('SUPPLIER')
  @Get('supplier-profile')
  supplier(@CurrentUser() u: AuthUser) {
    return this.profiles.supplier(u.sub);
  }

  @Roles('SUPPLIER')
  @Put('supplier-profile')
  saveSupplier(@CurrentUser() u: AuthUser, @Body(new ZodPipe(supplierProfileSchema)) body: SupplierProfileInput) {
    return this.profiles.saveSupplier(u.sub, body);
  }

  @Roles('DRIVER')
  @Get('driver-profile')
  driver(@CurrentUser() u: AuthUser) {
    return this.profiles.driver(u.sub);
  }

  @Roles('DRIVER')
  @Put('driver-profile')
  saveDriver(@CurrentUser() u: AuthUser, @Body(new ZodPipe(driverProfileSchema)) body: DriverProfileInput) {
    return this.profiles.saveDriver(u.sub, body);
  }
}

@Module({ controllers: [ProfilesController], providers: [ProfilesService], exports: [ProfilesService] })
export class ProfilesModule {}
