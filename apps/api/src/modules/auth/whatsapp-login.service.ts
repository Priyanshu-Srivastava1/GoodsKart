import { BadRequestException, ForbiddenException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import type { WhatsappLoginResult, WhatsappLoginStart } from '@goodskart/shared-types';
import { AttemptLimiter } from '../../common/attempt-limiter';
import { hmac, randomToken, safeEqualHex, sha256 } from '../../common/crypto';
import { config, phoneLoginMethod } from '../../config/config';
import { PrismaService } from '../../prisma/prisma.service';

/** No I, O, 0 or 1: on a computer some people type the code into their phone by hand. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE = /GK-?([A-HJ-NP-Z2-9]{8})/i;
const newCode = () => Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
const codeHash = (code: string) => hmac(config.otp.secret, `whatsapp:${code.toUpperCase()}`);

/** Loose per address, because Indian mobile networks put many phones behind one. */
const STARTS_PER_ADDRESS = 200;
const STARTS_PER_PHONE = 10;
/** Tries one browser may make: every 2.5 s for the 10 minutes a code lives, with room for a second tab. */
const FINISHES_PER_SECRET = 600;

/** The parts of a WhatsApp Cloud API webhook that we read. `from` is missing when the sender hides their number. */
interface WebhookBody {
  entry?: { changes?: { field?: string; value?: { messages?: { from?: string; type?: string; text?: { body?: string } }[] } }[] }[];
}

/**
 * Proves a mobile number without sending anything: the sign-in page shows a code, the person sends it to our WhatsApp
 * number, and WhatsApp tells us which number it came from. Incoming messages are free. A sign-in needs both the message
 * from the right number and the secret held by the browser that asked, so seeing the code is not enough.
 */
@Injectable()
export class WhatsappLoginService {
  private readonly logger = new Logger('WhatsApp');
  private readonly starts = new AttemptLimiter(15 * 60_000);
  private readonly finishes = new AttemptLimiter(15 * 60_000);

  constructor(private readonly prisma: PrismaService) {}

  async start(phone: string, ip = ''): Promise<WhatsappLoginStart> {
    if (phoneLoginMethod() !== 'whatsapp') {
      throw new ServiceUnavailableException({ message: 'WhatsApp sign-in is not switched on', code: 'WHATSAPP_OFF' });
    }
    this.starts.hit(`ip|${ip}`, STARTS_PER_ADDRESS);
    // With the address, so nobody can lock a stranger's number out of signing in.
    this.starts.hit(`${phone}|${ip}`, STARTS_PER_PHONE);
    const code = newCode();
    const secret = randomToken();
    const now = Date.now();
    await this.prisma.whatsappLogin.deleteMany({ where: { expiresAt: { lt: new Date(now - 86_400_000) } } });
    await this.prisma.whatsappLogin.create({
      data: { phone, codeHash: codeHash(code), secretHash: sha256(secret), expiresAt: new Date(now + config.whatsapp.ttlSeconds * 1000) },
    });
    return { secret, code: `GK-${code}`, number: config.whatsapp.number, expiresInSeconds: config.whatsapp.ttlSeconds };
  }

  /** The proven number, once. Before that, what we are waiting for. */
  async finish(secret: string): Promise<Exclude<WhatsappLoginResult, { status: 'done' }> | { phone: string }> {
    const secretHash = sha256(secret);
    this.finishes.hit(secretHash, FINISHES_PER_SECRET);
    const login = await this.prisma.whatsappLogin.findUnique({ where: { secretHash } });
    const expired = new BadRequestException({ message: 'This code has expired. Start again.', code: 'WHATSAPP_EXPIRED' });
    if (!login || login.usedAt || login.expiresAt.getTime() < Date.now()) throw expired;
    if (login.state === 'WRONG_NUMBER') return { status: 'wrong_number' };
    if (login.state === 'HIDDEN_NUMBER') return { status: 'hidden_number' };
    if (login.state !== 'CONFIRMED') return { status: 'waiting' };
    // Atomic: two tabs asking at the same moment can't both sign in.
    const used = await this.prisma.whatsappLogin.updateMany({ where: { id: login.id, usedAt: null }, data: { usedAt: new Date() } });
    if (used.count !== 1) throw expired;
    return { phone: login.phone };
  }

  webhookChallenge(query: Record<string, unknown>): string {
    const { verifyToken } = config.whatsapp;
    const token = query['hub.verify_token'];
    const challenge = query['hub.challenge'];
    if (!verifyToken || query['hub.mode'] !== 'subscribe' || typeof token !== 'string' || typeof challenge !== 'string' || sha256(token) !== sha256(verifyToken)) {
      throw new ForbiddenException('Wrong verify token');
    }
    return challenge;
  }

  async receive(rawBody: Buffer | undefined, signature = ''): Promise<void> {
    const { appSecret } = config.whatsapp;
    if (!appSecret || !rawBody || !safeEqualHex(hmac(appSecret, rawBody), signature.replace(/^sha256=/, ''))) {
      this.logger.warn('Webhook refused: the signature does not match WHATSAPP_APP_SECRET');
      throw new ForbiddenException('Bad signature');
    }
    const body = JSON.parse(rawBody.toString('utf8')) as WebhookBody;
    for (const change of (body.entry ?? []).flatMap((e) => e.changes ?? [])) {
      if (change.field !== 'messages') continue;
      for (const message of change.value?.messages ?? []) {
        const code = CODE.exec(message.text?.body ?? '')?.[1];
        if (code) await this.confirm(code, message.from);
      }
    }
  }

  private async confirm(code: string, from: string | undefined) {
    const login = await this.prisma.whatsappLogin.findUnique({ where: { codeHash: codeHash(code) } });
    if (!login) return;
    const state = !from ? 'HIDDEN_NUMBER' : from === `91${login.phone}` ? 'CONFIRMED' : 'WRONG_NUMBER';
    // Meta may deliver a message twice or out of order; a confirmed number stays confirmed.
    await this.prisma.whatsappLogin.updateMany({
      where: { id: login.id, usedAt: null, expiresAt: { gt: new Date() }, state: { not: 'CONFIRMED' } },
      data: { state },
    });
    this.logger.log(`Sign-in code received: ${state}`);
  }
}
