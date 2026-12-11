import { BadRequestException, HttpException, HttpStatus, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import type { OtpRequestResponse } from '@goodskart/shared-types';
import { config } from '../../config/config';
import { hmac, safeEqualHex } from '../../common/crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { SmsSender } from './sms/sms.sender';

const codeHash = (phone: string, code: string) => hmac(config.otp.secret, `${phone}:${code}`);

@Injectable()
export class OtpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsSender,
  ) {}

  /** Issue a code: 30 s resend cooldown, max N per phone per hour, code stored only as an HMAC. */
  async issue(phone: string, opts: { ip?: string; name?: string; email?: string } = {}): Promise<OtpRequestResponse> {
    const now = Date.now();
    const recent = await this.prisma.otpChallenge.findMany({
      where: { phone, createdAt: { gte: new Date(now - 60 * 60_000) } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    const last = recent[0];
    if (last) {
      const wait = config.otp.resendAfterSeconds - Math.floor((now - last.createdAt.getTime()) / 1000);
      if (wait > 0) throw new HttpException({ message: `Please wait ${wait} s before requesting a new code`, code: 'OTP_COOLDOWN' }, HttpStatus.TOO_MANY_REQUESTS);
    }
    if (recent.length >= config.otp.maxPerHour) {
      throw new HttpException({ message: 'Too many codes requested. Try again in an hour.', code: 'OTP_RATE_LIMIT' }, HttpStatus.TOO_MANY_REQUESTS);
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    // Only the newest code for a phone is valid.
    await this.prisma.otpChallenge.updateMany({ where: { phone, consumedAt: null }, data: { consumedAt: new Date() } });
    await this.prisma.otpChallenge.create({
      data: {
        phone,
        codeHash: codeHash(phone, code),
        pendingName: opts.name,
        pendingEmail: opts.email,
        expiresAt: new Date(now + config.otp.ttlSeconds * 1000),
        ip: opts.ip,
      },
    });
    try {
      await this.sms.sendOtp(phone, code);
    } catch {
      throw new ServiceUnavailableException('We could not send the SMS right now. Please try again.');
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
    if (challenge.attempts >= config.otp.maxAttempts) {
      throw new BadRequestException({ message: 'Too many wrong attempts. Request a new code.', code: 'OTP_LOCKED' });
    }
    if (!safeEqualHex(challenge.codeHash, codeHash(phone, code))) {
      await this.prisma.otpChallenge.update({ where: { id: challenge.id }, data: { attempts: { increment: 1 } } });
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
