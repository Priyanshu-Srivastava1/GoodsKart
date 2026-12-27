import { ConflictException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import type { AuthSession, OtpRequestResponse } from '@goodskart/shared-types';
import { AttemptLimiter } from '../../common/attempt-limiter';
import { verifyPassword } from '../../common/crypto';
import { config } from '../../config/config';
import { PrismaService } from '../../prisma/prisma.service';
import { meInclude, needsOnboarding, toUser, type UserWithAll } from '../users/mappers';
import { OtpService } from './otp.service';
import { FirebaseGoogleService } from './firebase-google.service';
import { FirebasePhoneService } from './firebase-phone.service';
import { TokenService, type ClientInfo } from './token.service';

/** Wrong admin passwords allowed per 15 minutes: from one address, and for one account from everywhere. */
const ADMIN_TRIES_PER_ADDRESS = 5;
const ADMIN_TRIES_PER_ACCOUNT = 50;

@Injectable()
export class AuthService {
  private readonly adminTries = new AttemptLimiter(15 * 60_000);

  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly tokens: TokenService,
    private readonly firebase: FirebasePhoneService,
    private readonly google: FirebaseGoogleService,
  ) {}

  requestOtp(phone: string, client: ClientInfo): Promise<OtpRequestResponse> {
    return this.otp.issue(phone, { ip: client.ip });
  }

  async register(input: { name: string; phone: string; email?: string }, client: ClientInfo): Promise<OtpRequestResponse> {
    if (input.email) {
      const taken = await this.prisma.user.findFirst({ where: { email: input.email, NOT: { phone: input.phone } } });
      if (taken) throw new ConflictException({ message: 'This email is already in use', code: 'EMAIL_TAKEN' });
    }
    return this.otp.issue(input.phone, { ip: client.ip, name: input.name, email: input.email });
  }

  /** Verify the OTP, then find or create the account. The phone number is the identity. */
  async verifyOtp(phone: string, code: string, client: ClientInfo): Promise<AuthSession> {
    const pending = await this.otp.verify(phone, code);
    return this.phoneSession(phone, client, pending);
  }

  async firebaseLogin(idToken: string, client: ClientInfo): Promise<AuthSession> {
    return this.phoneSession(await this.firebase.verify(idToken), client);
  }

  private async phoneSession(phone: string, client: ClientInfo, pending: { name?: string; email?: string } = {}): Promise<AuthSession> {
    const existing = await this.prisma.user.findUnique({ where: { phone }, include: meInclude });
    let user: UserWithAll;
    if (existing) {
      if (existing.status !== 'ACTIVE') throw new ForbiddenException({ message: 'This account is suspended. Contact support.', code: 'SUSPENDED' });
      user = await this.prisma.user.update({
        where: { id: existing.id },
        data: {
          phoneVerified: true,
          lastLoginAt: new Date(),
          name: existing.name ?? pending.name,
          email: existing.email ?? pending.email,
        },
        include: meInclude,
      });
    } else {
      user = await this.prisma.user.create({
        data: {
          phone,
          phoneVerified: true,
          name: pending.name,
          email: pending.email,
          lastLoginAt: new Date(),
          notifications: { create: { type: 'SYSTEM', title: 'Welcome to GoodsKart', body: 'Finish setting up your account to get started.' } },
        },
        include: meInclude,
      });
    }
    return this.session(user, client);
  }

  /** Staff sign-in: a real DB user with the ADMIN role and a scrypt password hash (see prisma/seed.ts). */
  async adminLogin(email: string, password: string, client: ClientInfo): Promise<AuthSession> {
    const account = email.toLowerCase();
    const address = `${account}|${client.ip ?? ''}`;
    this.adminTries.hit(address, ADMIN_TRIES_PER_ADDRESS);
    this.adminTries.hit(account, ADMIN_TRIES_PER_ACCOUNT);
    const user = await this.prisma.user.findUnique({ where: { email: account }, include: meInclude });
    const ok = !!user && (await verifyPassword(password, user.passwordHash));
    if (!user || !ok || !user.roles.some((r) => r.role === 'ADMIN')) {
      throw new UnauthorizedException({ message: 'Email or password is incorrect', code: 'BAD_CREDENTIALS' });
    }
    this.adminTries.clear(address);
    this.adminTries.clear(account);
    return this.adminSession(user, client);
  }

  /**
   * Google sign-in for the same admin account. Only the address in ADMIN_GOOGLE_EMAIL gets in, and it never creates an
   * account or grants a role. Profile emails are not proof of anything (anyone can type one), so they are not looked at.
   */
  async adminGoogleLogin(idToken: string, client: ClientInfo): Promise<AuthSession> {
    const { email, googleEmail } = config.admin;
    if (!email || !googleEmail) throw new ForbiddenException({ message: 'Google sign-in is not set up yet. Use your email and password.', code: 'GOOGLE_NOT_SET_UP' });
    const refused = new ForbiddenException({ message: 'This Google account is not allowed to open the admin panel', code: 'NOT_ALLOWED' });
    if ((await this.google.verify(idToken)) !== googleEmail) throw refused;
    const user = await this.prisma.user.findUnique({ where: { email }, include: meInclude });
    if (!user || !user.roles.some((r) => r.role === 'ADMIN')) throw refused;
    return this.adminSession(user, client);
  }

  private async adminSession(user: UserWithAll, client: ClientInfo): Promise<AuthSession> {
    if (user.status !== 'ACTIVE') throw new ForbiddenException({ message: 'This account is suspended', code: 'SUSPENDED' });
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    return this.session(user, client);
  }

  async session(user: UserWithAll, client: ClientInfo, familyId?: string): Promise<AuthSession> {
    const roles = user.roles.map((r) => r.role);
    const pair = familyId ? await this.tokens.reissue(user.id, familyId, client) : await this.tokens.issue(user.id, roles, client);
    return { ...pair, user: toUser(user), needsOnboarding: needsOnboarding(user) };
  }
}
