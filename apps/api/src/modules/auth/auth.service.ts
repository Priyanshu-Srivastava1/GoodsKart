import { BadRequestException, ConflictException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import type { AuthSession, OtpRequestResponse, WhatsappLoginResult } from '@goodskart/shared-types';
import type { ChangePasswordInput, PasswordSignUpInput } from '@goodskart/validation';
import type { AuthUser } from '../../common/auth';
import { AttemptLimiter } from '../../common/attempt-limiter';
import { hashPassword, verifyPassword } from '../../common/crypto';
import { config } from '../../config/config';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { meInclude, needsOnboarding, toUser, type UserWithAll } from '../users/mappers';
import { OtpService } from './otp.service';
import { FirebaseGoogleService } from './firebase-google.service';
import { FirebasePhoneService } from './firebase-phone.service';
import { TokenService, type ClientInfo } from './token.service';
import { WhatsappLoginService } from './whatsapp-login.service';

/** Wrong admin passwords allowed per 15 minutes: from one address, and for one account from everywhere. */
const ADMIN_TRIES_PER_ADDRESS = 5;
const ADMIN_TRIES_PER_ACCOUNT = 50;

/**
 * The same limits for drivers and suppliers, plus one per address across all numbers (guessing one password on many
 * numbers). The per-address ones are loose because Indian mobile networks put many phones behind one address.
 */
const USER_TRIES_PER_ADDRESS = 5;
const USER_TRIES_PER_ACCOUNT = 50;
const SIGN_INS_PER_ADDRESS = 200;
const SIGN_UPS_PER_ADDRESS = 30;

/** Compared when the number has no password, so the answer takes as long and doesn't reveal who has an account. */
const noPassword = hashPassword('no such account');

const welcome = { type: 'SYSTEM' as const, title: 'Welcome to Apna Vahaan', body: 'Finish setting up your account to get started.' };
const isDuplicate = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
const isAdmin = (user: UserWithAll) => user.roles.some((r) => r.role === 'ADMIN');

@Injectable()
export class AuthService {
  private readonly adminTries = new AttemptLimiter(15 * 60_000);
  private readonly userTries = new AttemptLimiter(15 * 60_000);
  private readonly signUps = new AttemptLimiter(60 * 60_000);

  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly tokens: TokenService,
    private readonly firebase: FirebasePhoneService,
    private readonly google: FirebaseGoogleService,
    private readonly whatsapp: WhatsappLoginService,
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
  async verifyOtp(phone: string, code: string, client: ClientInfo, newPassword?: string): Promise<AuthSession> {
    const pending = await this.otp.verify(phone, code);
    return this.phoneSession(phone, client, pending, newPassword);
  }

  async firebaseLogin(idToken: string, client: ClientInfo, newPassword?: string): Promise<AuthSession> {
    return this.phoneSession(await this.firebase.verify(idToken), client, {}, newPassword);
  }

  /** Signs in once the person's WhatsApp message has arrived; until then says what we are waiting for. */
  async whatsappFinish(secret: string, client: ClientInfo, newPassword?: string): Promise<WhatsappLoginResult> {
    const result = await this.whatsapp.finish(secret);
    if (!('phone' in result)) return result;
    return { status: 'done', session: await this.phoneSession(result.phone, client, {}, newPassword) };
  }

  /**
   * New account with a password. No SMS is sent, so the number stays unverified (phoneVerified = false) until its owner
   * signs in with a code; see phoneSession for what happens then. Never touches an account that already exists.
   */
  async passwordSignUp(input: PasswordSignUpInput, client: ClientInfo): Promise<AuthSession> {
    this.signUps.hit(client.ip ?? '', SIGN_UPS_PER_ADDRESS);
    const taken = new ConflictException({ message: 'This mobile number already has an account. Sign in instead.', code: 'PHONE_TAKEN' });
    if (await this.prisma.user.findUnique({ where: { phone: input.phone }, select: { id: true } })) throw taken;
    const passwordHash = await hashPassword(input.password);
    // skipDuplicates: two sign-ups at the same moment can't both win.
    const made = await this.prisma.user.createMany({ data: [{ phone: input.phone, name: input.name, passwordHash, lastLoginAt: new Date() }], skipDuplicates: true });
    if (made.count !== 1) throw taken;
    const { id } = await this.prisma.user.findUniqueOrThrow({ where: { phone: input.phone }, select: { id: true } });
    const user = await this.prisma.user.update({ where: { id }, data: { notifications: { create: welcome } }, include: meInclude });
    return this.session(user, client);
  }

  /** Drivers and suppliers only: staff accounts use the admin sign-in. */
  async passwordSignIn(phone: string, password: string, client: ClientInfo): Promise<AuthSession> {
    const address = `${phone}|${client.ip ?? ''}`;
    this.userTries.hit(`ip|${client.ip ?? ''}`, SIGN_INS_PER_ADDRESS);
    this.userTries.hit(address, USER_TRIES_PER_ADDRESS);
    this.userTries.hit(phone, USER_TRIES_PER_ACCOUNT);
    const user = await this.prisma.user.findUnique({ where: { phone }, include: meInclude });
    const ok = await verifyPassword(password, user?.passwordHash ?? (await noPassword));
    if (!user?.passwordHash || !ok || isAdmin(user)) {
      throw new UnauthorizedException({ message: 'Mobile number or password is incorrect', code: 'BAD_CREDENTIALS' });
    }
    this.userTries.clear(address);
    this.userTries.clear(phone);
    return this.activeSession(user, client);
  }

  /**
   * Google sign-in for drivers and suppliers. The account is found by Google's own id and never by email, so it can't open
   * an account just because that email was typed into it. Staff accounts are refused: they have their own sign-in.
   */
  async googleLogin(idToken: string, client: ClientInfo): Promise<AuthSession> {
    const google = await this.google.identify(idToken);
    const byId = () => this.prisma.user.findUnique({ where: { googleId: google.id }, include: meInclude });
    let user = await byId();
    if (!user) {
      this.signUps.hit(client.ip ?? '', SIGN_UPS_PER_ADDRESS);
      const staff = [config.admin.email, config.admin.googleEmail].includes(google.email);
      const emailTaken = staff || !!(await this.prisma.user.findUnique({ where: { email: google.email }, select: { id: true } }));
      try {
        user = await this.prisma.user.create({
          data: { googleId: google.id, name: google.name, email: emailTaken ? undefined : google.email, notifications: { create: welcome } },
          include: meInclude,
        });
      } catch (e) {
        // Two windows at the same moment: use the account the other one made.
        if (!isDuplicate(e) || !(user = await byId())) throw e;
      }
    }
    if (isAdmin(user)) throw new ForbiddenException({ message: 'Use the admin panel to sign in to this account', code: 'NOT_ALLOWED' });
    return this.activeSession(user, client);
  }

  /** Connect a Google account to the signed-in user. */
  async connectGoogle({ sub, sid }: AuthUser, idToken: string): Promise<void> {
    await this.tokens.assertSignedIn(sub, sid);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: sub }, include: meInclude });
    if (user.status !== 'ACTIVE') throw new ForbiddenException({ message: 'This account is suspended', code: 'SUSPENDED' });
    if (isAdmin(user)) throw new ForbiddenException({ message: 'Staff accounts use the admin sign-in', code: 'NOT_ALLOWED' });
    const { id: googleId } = await this.google.identify(idToken);
    if (user.googleId === googleId) return;
    if (user.googleId) throw new ConflictException({ message: 'Another Google account is already connected', code: 'GOOGLE_SET' });
    const taken = new ConflictException({ message: 'This Google account already opens another Apna Vahaan account', code: 'GOOGLE_TAKEN' });
    try {
      await this.prisma.$transaction(async (tx) => {
        // Someone who pressed "Continue with Google" first and then remembered their old account left an empty one behind:
        // no number and no role, so there is nothing in it to lose.
        await tx.user.deleteMany({ where: { googleId, phone: null, passwordHash: null, status: 'ACTIVE', roles: { none: {} }, supplier: null, driver: null } });
        await tx.user.update({ where: { id: sub }, data: { googleId } });
      });
    } catch (e) {
      throw isDuplicate(e) ? taken : e;
    }
  }

  /** Set or change the signed-in user's password and sign out every other device. */
  async changePassword({ sub, sid }: AuthUser, input: ChangePasswordInput): Promise<void> {
    await this.tokens.assertSignedIn(sub, sid);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: sub }, include: meInclude });
    if (user.status !== 'ACTIVE') throw new ForbiddenException({ message: 'This account is suspended', code: 'SUSPENDED' });
    if (isAdmin(user)) throw new ForbiddenException({ message: 'The admin password is set on the server', code: 'NOT_ALLOWED' });
    if (user.passwordHash) {
      const key = `change|${sub}`;
      this.userTries.hit(key, USER_TRIES_PER_ADDRESS);
      // 400, not 401: the app treats a 401 as an expired sign-in.
      if (!(await verifyPassword(input.currentPassword ?? '', user.passwordHash))) {
        throw new BadRequestException({ message: 'Your current password is incorrect', code: 'WRONG_PASSWORD' });
      }
      this.userTries.clear(key);
    }
    await this.prisma.user.update({ where: { id: sub }, data: { passwordHash: await hashPassword(input.newPassword) } });
    await this.tokens.revokeAllForUser(sub, sid);
  }

  /**
   * Someone proved they hold this number. A password or Google account added by a person who never proved it (those sign-ups
   * send no SMS) stops working here, and so do that person's sign-ins: otherwise anyone could sign up with a stranger's number
   * and keep a way into the account after its owner arrives.
   */
  private async phoneSession(phone: string, client: ClientInfo, pending: { name?: string; email?: string } = {}, newPassword?: string): Promise<AuthSession> {
    const existing = await this.prisma.user.findUnique({ where: { phone }, include: meInclude });
    let user: UserWithAll;
    if (existing) {
      if (existing.status !== 'ACTIVE') throw new ForbiddenException({ message: 'This account is suspended. Contact support.', code: 'SUSPENDED' });
      if (newPassword && isAdmin(existing)) throw new ForbiddenException({ message: 'The admin password is set on the server', code: 'NOT_ALLOWED' });
      const unproven = !existing.phoneVerified && !isAdmin(existing);
      const dropPassword = unproven && !newPassword && !!existing.passwordHash;
      const dropGoogle = unproven && !!existing.googleId;
      if (newPassword || dropPassword || dropGoogle) await this.tokens.revokeAllForUser(existing.id);
      user = await this.prisma.user.update({
        where: { id: existing.id },
        data: {
          phoneVerified: true,
          passwordHash: newPassword ? await hashPassword(newPassword) : dropPassword ? null : undefined,
          googleId: dropGoogle ? null : undefined,
          notifications: dropPassword || dropGoogle
            ? { create: { type: 'SYSTEM', title: 'Mobile number confirmed', body: `Sign-in methods added before this no longer work. ${dropGoogle ? 'Connect Google again' : 'Create a new password'} from Profile.` } }
            : undefined,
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
          passwordHash: newPassword ? await hashPassword(newPassword) : undefined,
          name: pending.name,
          email: pending.email,
          lastLoginAt: new Date(),
          notifications: { create: welcome },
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
    if (!user || !ok || !isAdmin(user)) {
      throw new UnauthorizedException({ message: 'Email or password is incorrect', code: 'BAD_CREDENTIALS' });
    }
    this.adminTries.clear(address);
    this.adminTries.clear(account);
    return this.activeSession(user, client);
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
    if (!user || !isAdmin(user)) throw refused;
    return this.activeSession(user, client);
  }

  private async activeSession(user: UserWithAll, client: ClientInfo): Promise<AuthSession> {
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
