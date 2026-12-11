import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import type { Address } from '@goodskart/shared-types';
import { addressSchema, addressUpdateSchema, type AddressInput, type AddressUpdateInput } from '@goodskart/validation';
import { CurrentUser, type AuthUser } from '../../common/auth';
import { ZodPipe } from '../../common/zod.pipe';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { toAddress } from '../users/mappers';

const MAX_ADDRESSES = 30;
type Tx = Prisma.TransactionClient;

@Injectable()
export class AddressesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Coordinates are stored as PostGIS geography; Prisma can't read/write that type, so raw SQL here. */
  private async locations(ids: string[]) {
    if (!ids.length) return new Map<string, { lat: number; lng: number }>();
    const rows = await this.prisma.$queryRaw<{ id: string; lat: number; lng: number }[]>`
      SELECT id, ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
      FROM "Address" WHERE id = ANY(${ids}::uuid[]) AND location IS NOT NULL`;
    return new Map(rows.map((r) => [r.id, { lat: r.lat, lng: r.lng }]));
  }

  private setLocation(tx: Tx, id: string, lat?: number, lng?: number) {
    if (lat === undefined || lng === undefined) return Promise.resolve(0);
    return tx.$executeRaw`UPDATE "Address" SET location = ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography WHERE id = ${id}::uuid`;
  }

  private async one(userId: string, id: string) {
    const a = await this.prisma.address.findFirst({ where: { id, userId } });
    if (!a) throw new NotFoundException('Address not found');
    return a;
  }

  async list(userId: string): Promise<Address[]> {
    const rows = await this.prisma.address.findMany({ where: { userId }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] });
    const loc = await this.locations(rows.map((r) => r.id));
    return rows.map((r) => toAddress(r, loc.get(r.id) ?? null));
  }

  async create(userId: string, input: AddressInput): Promise<Address> {
    const count = await this.prisma.address.count({ where: { userId } });
    if (count >= MAX_ADDRESSES) throw new BadRequestException(`You can save up to ${MAX_ADDRESSES} addresses`);
    const { lat, lng, isDefault: wantDefault, ...data } = input;
    const isDefault = count === 0 || !!wantDefault;
    const created = await this.prisma.$transaction(async (tx) => {
      if (isDefault) await tx.address.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } });
      const a = await tx.address.create({ data: { ...data, userId, isDefault } });
      await this.setLocation(tx, a.id, lat, lng);
      return a;
    });
    const loc = await this.locations([created.id]);
    return toAddress(created, loc.get(created.id) ?? null);
  }

  async update(userId: string, id: string, input: AddressUpdateInput): Promise<Address> {
    const current = await this.one(userId, id);
    const { lat, lng, isDefault, ...data } = input;
    const updated = await this.prisma.$transaction(async (tx) => {
      if (isDefault) await tx.address.updateMany({ where: { userId, isDefault: true, NOT: { id } }, data: { isDefault: false } });
      const a = await tx.address.update({ where: { id }, data: { ...data, isDefault: isDefault === false && current.isDefault ? true : isDefault } });
      await this.setLocation(tx, id, lat, lng);
      return a;
    });
    const loc = await this.locations([id]);
    return toAddress(updated, loc.get(id) ?? null);
  }

  async remove(userId: string, id: string) {
    const a = await this.one(userId, id);
    await this.prisma.$transaction(async (tx) => {
      await tx.address.delete({ where: { id } });
      if (a.isDefault) {
        const next = await tx.address.findFirst({ where: { userId }, orderBy: { createdAt: 'asc' } });
        if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
      }
    });
  }
}

@Controller('me/addresses')
export class AddressesController {
  constructor(private readonly addresses: AddressesService) {}

  @Get()
  list(@CurrentUser() u: AuthUser) {
    return this.addresses.list(u.sub);
  }

  @Post()
  create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(addressSchema)) body: AddressInput) {
    return this.addresses.create(u.sub, body);
  }

  @Patch(':id')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(addressUpdateSchema)) body: AddressUpdateInput) {
    return this.addresses.update(u.sub, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.addresses.remove(u.sub, id);
  }
}

@Module({ controllers: [AddressesController], providers: [AddressesService] })
export class AddressesModule {}
