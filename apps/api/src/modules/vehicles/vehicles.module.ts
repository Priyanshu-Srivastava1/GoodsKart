import {
  BadRequestException,
  ConflictException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { IMAGE_TYPES, type UploadedFileLike } from '../../common/media';
import { config } from '../../config/config';
import { StorageService } from '../documents/storage.service';
import type { Vehicle } from '@goodskart/shared-types';
import { vehicleSchema, vehicleUpdateSchema, type VehicleInput, type VehicleUpdateInput } from '@goodskart/validation';
import { CurrentUser, Roles, type AuthUser } from '../../common/auth';
import { ZodPipe } from '../../common/zod.pipe';
import { PrismaService } from '../../prisma/prisma.service';
import { toVehicle } from '../users/mappers';
import { Prisma } from '../../generated/prisma/client';
import { logVerification } from '../verification/verification-log';

const MAX_VEHICLES = 25;

@Injectable()
export class VehiclesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  /** Truck photo shown to suppliers in truck search. Replaces any previous photo. */
  async setPhoto(userId: string, id: string, file: UploadedFileLike | undefined): Promise<Vehicle> {
    const v = await this.owned(userId, id);
    if (!file) throw new BadRequestException('Attach a photo of the truck');
    const kind = IMAGE_TYPES[file.mimetype];
    if (!kind || !kind.magic(file.buffer)) throw new BadRequestException('Upload a JPG, PNG or WebP photo');
    const key = `vehicles/${v.id}/${randomUUID()}.${kind.ext}`;
    await this.storage.put(key, file.buffer);
    const updated = await this.prisma.vehicle.update({ where: { id }, data: { photoKey: key } });
    if (v.photoKey) await this.storage.remove(v.photoKey);
    return toVehicle(updated);
  }

  private async driverId(userId: string) {
    const d = await this.prisma.driverProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!d) throw new ForbiddenException({ message: 'Create your driver profile first', code: 'NO_PROFILE' });
    return d.id;
  }

  private async owned(userId: string, id: string) {
    const driverId = await this.driverId(userId);
    const v = await this.prisma.vehicle.findFirst({ where: { id, driverId } });
    if (!v) throw new NotFoundException('Vehicle not found');
    return v;
  }

  async list(userId: string): Promise<Vehicle[]> {
    const driverId = await this.driverId(userId);
    const rows = await this.prisma.vehicle.findMany({ where: { driverId }, orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] });
    return rows.map(toVehicle);
  }

  async create(userId: string, input: VehicleInput): Promise<Vehicle> {
    const driverId = await this.driverId(userId);
    const count = await this.prisma.vehicle.count({ where: { driverId } });
    if (count >= MAX_VEHICLES) throw new BadRequestException(`You can register up to ${MAX_VEHICLES} vehicles`);
    const isPrimary = count === 0 || !!input.isPrimary;
    const created = await this.prisma.$transaction(async (tx) => {
      if (isPrimary) await tx.vehicle.updateMany({ where: { driverId, isPrimary: true }, data: { isPrimary: false } });
      return tx.vehicle.create({ data: { ...input, driverId, isPrimary } });
    });
    return toVehicle(created);
  }

  async update(userId: string, id: string, input: VehicleUpdateInput): Promise<Vehicle> {
    const v = await this.owned(userId, id);
    const reverify = input.registrationNumber !== undefined && input.registrationNumber !== v.registrationNumber;
    // Size decides which licence class is enough, so a truck approved by the rules goes back to the queue when it changes.
    const resized =
      v.status === 'APPROVED' &&
      !v.reviewedById &&
      v.registrySource === 'digilocker' &&
      ((input.truckType !== undefined && input.truckType !== v.truckType) || (input.capacityTonnes !== undefined && Number(input.capacityTonnes) !== Number(v.capacityTonnes)));
    const updated = await this.prisma.$transaction(async (tx) => {
      if (input.isPrimary) await tx.vehicle.updateMany({ where: { driverId: v.driverId, isPrimary: true, NOT: { id } }, data: { isPrimary: false } });
      // An approved RC was for the old number.
      if (reverify) await tx.document.updateMany({ where: { vehicleId: id, type: 'VEHICLE_RC', status: 'APPROVED' }, data: { status: 'PENDING', reviewedAt: null, reviewedById: null } });
      return tx.vehicle.update({
        where: { id },
        data: {
          ...input,
          isPrimary: input.isPrimary === false && v.isPrimary ? true : input.isPrimary,
          // A new number is a different truck as far as the registry is concerned: check and review again.
          ...(reverify
            ? { status: 'PENDING', reviewNote: null, reviewedAt: null, reviewedById: null, registryCheck: 'NOT_CHECKED', registrySource: null, registryCheckedAt: null, registryDetails: Prisma.DbNull }
            : resized
              ? { status: 'PENDING', reviewedAt: null }
              : {}),
        },
      });
    });
    const corrected = (['registrationNumber', 'truckType', 'capacityTonnes', 'make', 'model', 'manufactureYear'] as const).filter(
      (k) => input[k] !== undefined && String(input[k]) !== String(k === 'capacityTonnes' ? Number(v[k]) : v[k]),
    );
    if (corrected.length && (v.registryCheck !== 'NOT_CHECKED' || v.status !== 'PENDING')) {
      await logVerification(this.prisma, {
        userId,
        kind: 'VEHICLE_RC',
        action: 'DETAILS_CORRECTED',
        subject: updated.registrationNumber,
        vehicleId: id,
        detail: `Driver changed: ${corrected.join(', ')}`,
        fields: [...corrected],
      });
    }
    return toVehicle(updated);
  }

  async remove(userId: string, id: string) {
    const v = await this.owned(userId, id);
    const busy = await this.prisma.booking.count({ where: { vehicleId: id, status: { in: ['ACCEPTED', 'IN_TRANSIT'] } } });
    if (busy) throw new BadRequestException('This vehicle is on an active trip');
    const history = (await this.prisma.booking.count({ where: { vehicleId: id } })) + (await this.prisma.loadQuote.count({ where: { vehicleId: id } }));
    if (history) throw new ConflictException({ message: 'This truck has trips or offers on record, so it can’t be removed. Contact support to retire it.', code: 'VEHICLE_HAS_HISTORY' });
    await this.prisma.$transaction(async (tx) => {
      await tx.loadInvite.deleteMany({ where: { vehicleId: id } });
      await tx.vehicle.delete({ where: { id } });
      if (v.isPrimary) {
        const next = await tx.vehicle.findFirst({ where: { driverId: v.driverId }, orderBy: { createdAt: 'asc' } });
        if (next) await tx.vehicle.update({ where: { id: next.id }, data: { isPrimary: true } });
      }
    });
    if (v.photoKey) await this.storage.remove(v.photoKey);
  }
}

@Controller('me/vehicles')
@Roles('DRIVER')
export class VehiclesController {
  constructor(private readonly vehicles: VehiclesService) {}

  @Get()
  list(@CurrentUser() u: AuthUser) {
    return this.vehicles.list(u.sub);
  }

  @Post()
  create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(vehicleSchema)) body: VehicleInput) {
    return this.vehicles.create(u.sub, body);
  }

  @Patch(':id')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(vehicleUpdateSchema)) body: VehicleUpdateInput) {
    return this.vehicles.update(u.sub, id, body);
  }

  /** multipart/form-data: file */
  @Put(':id/photo')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: config.uploads.maxBytes, files: 1 } }))
  photo(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: UploadedFileLike | undefined) {
    return this.vehicles.setPhoto(u.sub, id, file);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.vehicles.remove(u.sub, id);
  }
}

@Module({ controllers: [VehiclesController], providers: [VehiclesService] })
export class VehiclesModule {}
