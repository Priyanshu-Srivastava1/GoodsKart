import { BadRequestException, HttpException, HttpStatus, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { isIPv6 } from 'node:net';
import type { OtpRequestResponse } from '@goodskart/shared-types';
import { config } from '../../config/config';
import { hmac, safeEqualHex } from '../../common/crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { SmsSender } from './sms/sms.sender';

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

const codeHash = (phone: string, code: string) => hmac(config.otp.secret, `${phone}:${code}`);
const tooMany = (message: string, code: string) => new HttpException({ message, code }, HttpStatus.TOO_MANY_REQUESTS);

/** One home or phone gets a whole IPv6 /64 block, so all its addresses count as one. */
function network(ip?: string): string | undefined {
  if (!ip || !isIPv6(ip) || ip.includes('.')) return ip;
  const [head = '', tail = ''] = ip.split('::');
  const left = head.split(':').filter(Boolean);
  const right = tail.split(':').filter(Boolean);
  const groups = ip.includes('::') ? [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right] : left;
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':')}::/64`;
}

@Injectable()
export class OtpService {
  private readonly logger = new Logger('OTP');

  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsSender,
  ) {}

  /**
   * Issue a code, stored only as an HMAC. Limits, because an SMS costs money: a pause between codes and a number per hour for
   * one phone, a number per hour for one visitor, and a number per day for the whole site.
   */
  async issue(phone: string, opts: { ip?: string; name?: string; email?: string } = {}): Promise<OtpRequestResponse> {
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const address = network(opts.ip);
    await this.prisma.$transaction(async (tx) => {
      // One at a time, so requests sent together can't slip past the limits.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('otp-issue'))`;
      const now = Date.now();
      await tx.otpChallenge.deleteMany({ where: { createdAt: { lt: new Date(now - DAY) } } });
      const today = await tx.otpChallenge.findMany({ orderBy: { createdAt: 'desc' }, select: { phone: true, ip: true, createdAt: true } });
      const lastHour = today.filter((c) => c.createdAt.getTime() > now - HOUR);
      const samePhone = lastHour.filter((c) => c.phone === phone);
      if (samePhone[0]) {
        const wait = config.otp.resendAfterSeconds - Math.floor((now - samePhone[0].createdAt.getTime()) / 1000);
        if (wait > 0) throw tooMany(`Please wait ${wait} s before requesting a new code`, 'OTP_COOLDOWN');
      }
      if (samePhone.length >= config.otp.maxPerHour || (address && lastHour.filter((c) => c.ip === address).length >= config.otp.maxPerAddressPerHour)) {
        throw tooMany('Too many codes requested. Try again in an hour.', 'OTP_RATE_LIMIT');
      }
      if (today.length >= config.otp.maxPerDay) {
        this.logger.warn(`Daily limit reached: ${config.otp.maxPerDay} codes in 24 hours (OTP_MAX_PER_DAY)`);
        throw tooMany('No more SMS codes can be sent today. Use your password or Google.', 'OTP_DAILY_LIMIT');
      }
      // Only the newest code for a phone is valid.
      await tx.otpChallenge.updateMany({ where: { phone, consumedAt: null }, data: { consumedAt: new Date() } });
      await tx.otpChallenge.create({
        data: {
          phone,
          codeHash: codeHash(phone, code),
          pendingName: opts.name,
          pendingEmail: opts.email,
          expiresAt: new Date(now + config.otp.ttlSeconds * 1000),
          ip: address,
        },
      });
    });
    try {
      await this.sms.sendOtp(phone, code);
    } catch (e) {
      if (e instanceof HttpException) throw e;
      throw new ServiceUnavailableException({ message: 'We could not send the SMS right now. Please try again.', code: 'OTP_SEND_FAILED' });
    }
    return {
      retryAfterSeconds: config.otp.resendAfterSeconds,
      expiresInSeconds: config.otp.ttlSeconds,
      // config.otp.devLog is false whenever NODE_ENV=production.
      ...(config.otp.devLog ? { devCode: code } : {}),
    };
  }

  /** Check a code. Returns the name/email captured at registration. Wrong codes count toward a 5-attempt limit. */
  async verify(phone: string, code: string): Promise<{ name?: string; email?: string }> {
    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { phone, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge || challenge.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException({ message: 'This code has expired. Request a new one.', code: 'OTP_EXPIRED' });
    }
    // Count first, then compare: guesses sent together can't slip past the limit.
    const counted = await this.prisma.otpChallenge.updateMany({
      where: { id: challenge.id, attempts: { lt: config.otp.maxAttempts } },
      data: { attempts: { increment: 1 } },
    });
    if (counted.count !== 1) {
      throw new BadRequestException({ message: 'Too many wrong attempts. Request a new code.', code: 'OTP_LOCKED' });
    }
    if (!safeEqualHex(challenge.codeHash, codeHash(phone, code))) {
      throw new BadRequestException({ message: 'That code is not right. Please check and try again.', code: 'OTP_INVALID' });
    }
    // Atomic consume: a code can only be used once even under concurrent requests.
    const consumed = await this.prisma.otpChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (consumed.count !== 1) throw new BadRequestException({ message: 'This code was already used.', code: 'OTP_USED' });
    return { name: challenge.pendingName ?? undefined, email: challenge.pendingEmail ?? undefined };
  }
}
