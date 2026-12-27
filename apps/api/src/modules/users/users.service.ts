import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AppRole, Me, RoleName } from '@goodskart/shared-types';
import type { UpdateMeInput } from '@goodskart/validation';
import { AttemptLimiter } from '../../common/attempt-limiter';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { meInclude, toMe, type UserWithAll } from './mappers';

@Injectable()
export class UsersService {
  /** Trying many numbers would show which ones have accounts. */
  private readonly numberTries = new AttemptLimiter(60 * 60_000);

  constructor(private readonly prisma: PrismaService) {}

  async load(userId: string): Promise<UserWithAll> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: meInclude });
    if (!user) throw new NotFoundException({ message: 'Account not found', code: 'NOT_FOUND' });
    if (user.status !== 'ACTIVE') throw new ForbiddenException({ message: 'This account is suspended', code: 'SUSPENDED' });
    return user;
  }

  async me(userId: string): Promise<Me> {
    return toMe(await this.load(userId));
  }

  async update(userId: string, input: UpdateMeInput): Promise<Me> {
    if (input.phone !== undefined) await this.addPhone(userId, input.phone);
    if (input.name === undefined && input.email === undefined) return this.me(userId);
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.user.findUnique({ where: { id: userId }, select: { name: true } });
      await tx.user.update({ where: { id: userId }, data: { name: input.name, email: input.email === '' ? null : input.email } });
      // Shared records were compared with the old name: they must not approve anything for the new one.
      if (input.name !== undefined && input.name.trim().toUpperCase() !== (before?.name ?? '').trim().toUpperCase()) {
        await tx.driverProfile.updateMany({
          where: { userId, dlRegistrySource: 'digilocker' },
          data: { dlRegistryCheck: 'NOT_CHECKED', dlRegistrySource: null, dlRegistryCheckedAt: null, dlRegistryDetails: Prisma.DbNull },
        });
        await tx.vehicle.updateMany({
          where: { driver: { userId }, status: { not: 'APPROVED' }, registrySource: 'digilocker' },
          data: { registryCheck: 'NOT_CHECKED', registrySource: null, registryCheckedAt: null, registryDetails: Prisma.DbNull },
        });
      }
    });
    return this.me(userId);
  }

  /** The first number of an account made with Google. It stays unverified, like a password sign-up. Never replaces a number. */
  private async addPhone(userId: string, phone: string) {
    const user = await this.load(userId);
    if (user.phone === phone) return;
    if (user.phone) throw new ConflictException({ message: "The mobile number can't be changed here", code: 'PHONE_SET' });
    this.numberTries.hit(userId, 10);
    const taken = new ConflictException({ message: 'This mobile number already has an account. Sign in to it, then connect Google from Profile.', code: 'PHONE_TAKEN' });
    if (await this.prisma.user.findUnique({ where: { phone }, select: { id: true } })) throw taken;
    try {
      await this.prisma.user.updateMany({ where: { id: userId, phone: null }, data: { phone, phoneVerified: false } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw taken;
      throw e;
    }
  }

  /** A phone number is either a supplier or a driver, never both. Admin is granted separately. */
  async grantAppRole(userId: string, role: AppRole): Promise<UserWithAll> {
    const user = await this.load(userId);
    const held = user.roles.map((r) => r.role);
    const other: RoleName = role === 'DRIVER' ? 'SUPPLIER' : 'DRIVER';
    if (held.includes(other)) {
      throw new ConflictException({ message: `This number is already registered as a ${other.toLowerCase()}`, code: 'ROLE_CONFLICT' });
    }
    // Drivers and suppliers call each other, so nobody gets in without a number.
    if (!user.phone) throw new BadRequestException({ message: 'Add your mobile number first', code: 'PHONE_REQUIRED' });
    if (!held.includes(role)) await this.prisma.userRole.create({ data: { userId, role } });
    return this.load(userId);
  }
}
