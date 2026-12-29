import { BadGatewayException, BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHmac } from 'node:crypto';
import { formatINR, type AdminPaymentEventRow, type BookingPaymentState, type CheckoutStart, type Paginated, type PaymentRecord, type PaymentsConfig, type PaymentStatus } from '@goodskart/shared-types';
import type { AdminPaymentsQuery, CheckoutVerifyInput, RefundInput } from '@goodskart/validation';
import { config } from '../../config/config';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { checkoutSignatureValid, keyMode, RazorpayClient, RazorpayError, razorpayEnabled, webhookSignatureValid, type RzpPayment, type RzpRefund } from './razorpay.client';

const paymentInclude = {
  booking: { select: { id: true, code: true, status: true, pickupCity: true, dropCity: true, supplier: { select: { businessName: true, userId: true, user: { select: { phone: true, name: true } } } } } },
  refunds: { orderBy: { createdAt: 'desc' } },
} satisfies Prisma.PaymentInclude;
type PaymentRow = Prisma.PaymentGetPayload<{ include: typeof paymentInclude }>;

/** Forward-only order: a late "failed" webhook never undoes a captured payment. */
const RANK: Record<PaymentStatus, number> = { CREATED: 0, FAILED: 1, AUTHORIZED: 2, CAPTURED: 3, PARTIALLY_REFUNDED: 4, REFUNDED: 5 };
const PAID: PaymentStatus[] = ['AUTHORIZED', 'CAPTURED', 'PARTIALLY_REFUNDED'];
const PAYABLE_BOOKING = ['ACCEPTED', 'IN_TRANSIT', 'DELIVERED'];
/** Reuse an unpaid order for this long instead of creating a new one on every tap. */
const ORDER_REUSE_MS = 30 * 60_000;
const TOKEN_TTL = '30m';

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export function toPaymentRecord(p: PaymentRow): PaymentRecord {
  return {
    id: p.id,
    bookingId: p.bookingId,
    bookingCode: p.booking.code,
    bookingStatus: p.booking.status,
    route: `${p.booking.pickupCity} → ${p.booking.dropCity}`,
    supplierName: p.booking.supplier.businessName,
    amount: Number(p.amountPaise),
    refunded: Number(p.refundedPaise),
    currency: p.currency,
    status: p.status,
    mode: p.mode,
    method: p.method,
    razorpayOrderId: p.razorpayOrderId,
    razorpayPaymentId: p.razorpayPaymentId,
    errorDescription: p.errorDescription,
    signatureVerified: !!p.signatureVerifiedAt,
    createdAt: p.createdAt.toISOString(),
    capturedAt: iso(p.capturedAt),
    refunds: p.refunds.map((r) => ({ id: r.id, razorpayRefundId: r.razorpayRefundId, amount: Number(r.amountPaise), status: r.status, reason: r.reason, createdAt: r.createdAt.toISOString(), processedAt: iso(r.processedAt) })),
  };
}

interface CheckoutClaims {
  sub: string; // payment id
  u: string; // supplier user id
  r: string; // return URL
  typ: 'checkout';
}

/**
 * Razorpay payments for bookings (test mode until live keys are explicitly allowed).
 * The supplier pays GoodsKart's Razorpay account. Nothing is held in escrow and no driver payout happens here.
 * A payment counts only after the checkout signature or a signed webhook confirms it.
 */
@Injectable()
export class PaymentsService {
  private readonly log = new Logger('Payments');

  constructor(
    private readonly prisma: PrismaService,
    private readonly rzp: RazorpayClient,
    private readonly jwt: JwtService,
  ) {}

  config(): PaymentsConfig {
    const enabled = razorpayEnabled();
    return { enabled, mode: enabled ? keyMode() : null, webhook: enabled && !!config.razorpay.webhookSecret };
  }

  private requireEnabled() {
    if (!razorpayEnabled()) throw new ServiceUnavailableException({ message: 'Online payments are not set up yet', code: 'PAYMENTS_NOT_CONFIGURED' });
  }

  /** Separate secret from access tokens, so a checkout link can never be used as a login. */
  private get tokenSecret() {
    return createHmac('sha256', config.jwt.accessSecret).update('goodskart-checkout-v1').digest('hex');
  }

  private async supplierBooking(userId: string, bookingId: string) {
    const b = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: { supplier: { select: { userId: true, businessName: true } } } });
    if (!b || b.supplier.userId !== userId) throw new NotFoundException('Booking not found');
    return b;
  }

  async bookingState(userId: string, bookingId: string): Promise<BookingPaymentState> {
    const b = await this.supplierBooking(userId, bookingId);
    const rows = await this.prisma.payment.findMany({ where: { bookingId }, include: paymentInclude, orderBy: { createdAt: 'desc' } });
    const best = rows.find((r) => r.status !== 'CREATED' && r.status !== 'FAILED') ?? rows[0] ?? null;
    const cfg = this.config();
    let state: BookingPaymentState['state'];
    if (best?.status === 'REFUNDED') state = 'REFUNDED';
    else if (best?.status === 'PARTIALLY_REFUNDED') state = 'PARTIALLY_REFUNDED';
    else if (best && (best.status === 'CAPTURED' || best.status === 'AUTHORIZED')) state = best.status === 'CAPTURED' ? 'PAID' : 'PENDING';
    else if (!PAYABLE_BOOKING.includes(b.status)) state = 'NOT_PAYABLE';
    else if (!cfg.enabled) state = 'NOT_CONFIGURED';
    else state = 'UNPAID';
    return { bookingId, amount: Number(b.farePaise), state, canPay: state === 'UNPAID', latest: best ? toPaymentRecord(best) : null, config: cfg };
  }

  /** Creates (or reuses) a Razorpay order on the server and returns a short-lived hosted checkout link. */
  async startCheckout(userId: string, bookingId: string, returnUrl: string | undefined, origin: string): Promise<CheckoutStart> {
    this.requireEnabled();
    const b = await this.supplierBooking(userId, bookingId);
    if (!PAYABLE_BOOKING.includes(b.status)) throw new ConflictException({ message: 'This booking can no longer be paid', code: 'NOT_PAYABLE' });
    const paid = await this.prisma.payment.findFirst({ where: { bookingId, status: { in: [...PAID, 'REFUNDED'] } } });
    if (paid || b.fareReceivedAt) throw new ConflictException({ message: 'This booking is already paid', code: 'ALREADY_PAID' });
    let p = await this.prisma.payment.findFirst({
      where: { bookingId, status: { in: ['CREATED', 'FAILED'] }, amountPaise: b.farePaise, mode: keyMode() ?? 'test', createdAt: { gt: new Date(Date.now() - ORDER_REUSE_MS) } },
      orderBy: { createdAt: 'desc' },
    });
    if (!p) {
      const receipt = `${b.code}-${Date.now().toString(36)}`.slice(0, 40);
      let order;
      try {
        order = await this.rzp.createOrder(Number(b.farePaise), receipt, { bookingId: b.id, bookingCode: b.code });
      } catch (e) {
        throw this.upstream(e, 'create the payment order');
      }
      if (order.amount !== Number(b.farePaise) || order.currency !== 'INR') throw new BadGatewayException('Razorpay returned a different amount');
      p = await this.prisma.payment.create({
        data: { bookingId, razorpayOrderId: order.id, amountPaise: b.farePaise, currency: 'INR', mode: keyMode() ?? 'test', receipt, createdById: userId },
      });
    }
    const r = this.safeReturnUrl(returnUrl);
    const token = this.jwt.sign({ sub: p.id, u: userId, r, typ: 'checkout' } satisfies CheckoutClaims, { secret: this.tokenSecret, expiresIn: TOKEN_TTL });
    const base = config.publicApiUrl || origin;
    return { paymentId: p.id, orderId: p.razorpayOrderId, amount: Number(p.amountPaise), checkoutUrl: `${base}/payments/checkout?t=${encodeURIComponent(token)}` };
  }

  /**
   * Where the checkout page may send the browser back to. Allowed: our app's own scheme (and Expo Go's exp://
   * while developing), and pages of our own website: WEBSITE_URL / CORS_ORIGINS, plus in development any
   * localhost or private-network (LAN) address, since the site is opened from localhost or the laptop's Wi-Fi IP.
   * Anything else falls back to the default.
   */
  private safeReturnUrl(u?: string): string {
    if (!u || u.length >= 300) return config.appReturnUrl;
    if (/^goodskart:\/\//.test(u) || (!config.isProd && /^exps?:\/\//.test(u)) || u.startsWith(config.appReturnUrl)) return u;
    let url: URL;
    try {
      url = new URL(u);
    } catch {
      return config.appReturnUrl;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return config.appReturnUrl;
    const origin = url.origin;
    const lan = /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(url.hostname);
    if (!config.isProd && lan) return u;
    const allowed = config.corsOrigins.map((o) => o.replace(/\/+$/, ''));
    return allowed.includes(origin) ? u : config.appReturnUrl;
  }

  private claims(token: string): CheckoutClaims {
    try {
      const c = this.jwt.verify<CheckoutClaims>(token, { secret: this.tokenSecret });
      if (c.typ !== 'checkout') throw new Error();
      return c;
    } catch {
      throw new ForbiddenException({ message: 'This payment link has expired. Go back to the app and tap Pay again.', code: 'CHECKOUT_EXPIRED' });
    }
  }

  /** Data for the hosted checkout page. */
  async checkoutContext(token: string) {
    this.requireEnabled();
    const c = this.claims(token);
    const p = await this.prisma.payment.findUnique({ where: { id: c.sub }, include: paymentInclude });
    if (!p || p.booking.supplier.userId !== c.u) throw new NotFoundException('Payment not found');
    return {
      keyId: config.razorpay.keyId,
      orderId: p.razorpayOrderId,
      amount: Number(p.amountPaise),
      amountText: formatINR(Number(p.amountPaise)),
      bookingCode: p.booking.code,
      route: `${p.booking.pickupCity} → ${p.booking.dropCity}`,
      phone: p.booking.supplier.user.phone,
      name: p.booking.supplier.user.name ?? p.booking.supplier.businessName,
      status: p.status,
      mode: p.mode,
      returnUrl: `${c.r}${c.r.includes('?') ? '&' : '?'}bookingId=${p.bookingId}`,
    };
  }

  /** Hosted checkout posts the Razorpay handler response here. */
  async verifyFromCheckout(token: string, body: CheckoutVerifyInput): Promise<PaymentRecord> {
    const c = this.claims(token);
    return this.verifySignature(c.u, body);
  }

  /** Signature check of a Standard Checkout success response, then the payment is read back from Razorpay. */
  async verifySignature(userId: string, body: CheckoutVerifyInput): Promise<PaymentRecord> {
    this.requireEnabled();
    const p = await this.prisma.payment.findUnique({ where: { razorpayOrderId: body.razorpay_order_id }, include: paymentInclude });
    if (!p || p.booking.supplier.userId !== userId) throw new NotFoundException('Payment not found');
    if (!checkoutSignatureValid(body.razorpay_order_id, body.razorpay_payment_id, body.razorpay_signature)) {
      this.log.warn(`Bad checkout signature for order ${body.razorpay_order_id}`);
      throw new BadRequestException({ message: 'Payment could not be verified', code: 'BAD_SIGNATURE' });
    }
    await this.prisma.payment.update({ where: { id: p.id }, data: { signatureVerifiedAt: p.signatureVerifiedAt ?? new Date() } });
    try {
      const entity = await this.rzp.fetchPayment(body.razorpay_payment_id);
      await this.apply(p.id, entity, 'checkout');
    } catch (e) {
      // The signature alone proves Razorpay accepted the payment; mark it authorised and let the webhook confirm capture.
      this.log.warn(`Could not read payment ${body.razorpay_payment_id} back: ${(e as Error).message}`);
      if (RANK[p.status] < RANK.AUTHORIZED) {
        await this.prisma.payment.update({ where: { id: p.id }, data: { status: 'AUTHORIZED', razorpayPaymentId: body.razorpay_payment_id } });
      }
    }
    return this.record(p.id);
  }

  /** Applies a Razorpay payment entity to our row (checkout read-back, webhook or admin sync). Returns a short outcome note. */
  private async apply(paymentRowId: string, e: RzpPayment, via: string): Promise<string> {
    const p = await this.prisma.payment.findUniqueOrThrow({ where: { id: paymentRowId } });
    if (e.order_id !== p.razorpayOrderId) return `ignored: payment ${e.id} belongs to another order`;
    if (e.amount !== Number(p.amountPaise) || e.currency !== p.currency) {
      this.log.error(`Amount mismatch on ${p.razorpayOrderId}: ${e.amount} ${e.currency}`);
      return 'ignored: amount or currency does not match the order';
    }
    let next: PaymentStatus =
      e.status === 'captured' ? 'CAPTURED' : e.status === 'authorized' ? 'AUTHORIZED' : e.status === 'failed' ? 'FAILED' : e.status === 'refunded' ? 'REFUNDED' : 'CREATED';
    if (next === 'CAPTURED' && e.refund_status === 'partial') next = 'PARTIALLY_REFUNDED';
    if (e.refund_status === 'full') next = 'REFUNDED';
    // A different attempt on an order that is already paid (e.g. a failed retry) never overwrites the paid one.
    if (p.razorpayPaymentId && p.razorpayPaymentId !== e.id && RANK[p.status] >= RANK.AUTHORIZED) return `ignored: order already paid by ${p.razorpayPaymentId}`;
    if (RANK[next] < RANK[p.status]) return `no change (${p.status})`;
    const data: Prisma.PaymentUpdateInput = {
      status: next,
      razorpayPaymentId: e.id,
      method: e.method ?? p.method,
      errorCode: next === 'FAILED' ? (e.error_code ?? null) : null,
      errorDescription: next === 'FAILED' ? (e.error_description ?? null) : null,
      ...(next === 'CAPTURED' && !p.capturedAt ? { capturedAt: new Date() } : {}),
      ...(e.amount_refunded != null ? { refundedPaise: BigInt(Math.max(Number(p.refundedPaise), e.amount_refunded)) } : {}),
    };
    await this.prisma.payment.update({ where: { id: p.id }, data });
    if (next === 'CAPTURED' && p.status !== 'CAPTURED') await this.notifyPaid(p.id);
    return `${p.status} → ${next} (${via})`;
  }

  private async notifyPaid(paymentId: string) {
    const p = await this.prisma.payment.findUniqueOrThrow({ where: { id: paymentId }, include: paymentInclude });
    await this.prisma.notification.create({
      data: { userId: p.booking.supplier.userId, type: 'PAYMENT', title: 'Payment received', body: `${formatINR(Number(p.amountPaise))} for ${p.booking.code} (${p.mode === 'test' ? 'Razorpay test mode' : 'Razorpay'}).` },
    });
  }

  private async record(id: string) {
    return toPaymentRecord(await this.prisma.payment.findUniqueOrThrow({ where: { id }, include: paymentInclude }));
  }

  // ------------------------------------------------------------------ webhook

  /** Razorpay webhook. Signature over the raw body; each event id is handled once. */
  async webhook(raw: Buffer | undefined, signature: string | undefined, eventId: string | undefined): Promise<{ ok: true; outcome: string }> {
    if (!config.razorpay.webhookSecret) throw new ServiceUnavailableException({ message: 'Webhook secret not set', code: 'WEBHOOK_NOT_CONFIGURED' });
    if (!raw || !signature || !webhookSignatureValid(raw, signature)) {
      this.log.warn('Rejected a Razorpay webhook with a bad signature');
      throw new BadRequestException({ message: 'Invalid signature', code: 'BAD_SIGNATURE' });
    }
    let body: { event?: string; payload?: { payment?: { entity?: RzpPayment }; refund?: { entity?: RzpRefund } } };
    try {
      body = JSON.parse(raw.toString('utf8'));
    } catch {
      throw new BadRequestException('Invalid JSON');
    }
    const event = String(body.event ?? 'unknown');
    const id = eventId || `${event}:${createHmac('sha256', 'dedupe').update(raw).digest('hex').slice(0, 32)}`;
    if (await this.prisma.paymentEvent.findUnique({ where: { razorpayEventId: id } })) return { ok: true, outcome: 'duplicate' };

    const pay = body.payload?.payment?.entity;
    const refund = body.payload?.refund?.entity;
    let row = pay?.order_id ? await this.prisma.payment.findUnique({ where: { razorpayOrderId: pay.order_id } }) : null;
    if (!row && (refund?.payment_id || pay?.id)) row = await this.prisma.payment.findUnique({ where: { razorpayPaymentId: refund?.payment_id ?? pay!.id } });

    let outcome = 'ignored: not an Apna Vahaan order';
    if (row) {
      if (event.startsWith('refund.') && refund) outcome = await this.applyRefund(row.id, refund, null);
      else if (pay && (event.startsWith('payment.') || event === 'order.paid')) outcome = await this.apply(row.id, pay, `webhook ${event}`);
      else outcome = 'ignored: event not used';
    }
    try {
      await this.prisma.paymentEvent.create({
        data: { razorpayEventId: id, event, paymentId: row?.id ?? null, razorpayPaymentId: refund?.payment_id ?? pay?.id ?? null, razorpayOrderId: pay?.order_id ?? null, outcome },
      });
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
    }
    return { ok: true, outcome };
  }

  // ------------------------------------------------------------------ refunds

  private async applyRefund(paymentRowId: string, r: RzpRefund, meta: { reason: string; by: string } | null): Promise<string> {
    const status = r.status === 'processed' ? 'PROCESSED' : r.status === 'failed' ? 'FAILED' : 'PENDING';
    const existing = await this.prisma.refund.findUnique({ where: { razorpayRefundId: r.id } });
    if (existing) {
      // PROCESSED and FAILED are final.
      if (existing.status === 'PENDING' && status !== 'PENDING') await this.prisma.refund.update({ where: { id: existing.id }, data: { status, processedAt: status === 'PROCESSED' ? new Date() : null } });
    } else {
      await this.prisma.refund.create({
        data: { paymentId: paymentRowId, razorpayRefundId: r.id, amountPaise: BigInt(r.amount), status, reason: meta?.reason ?? 'Refund made in the Razorpay dashboard', createdById: meta?.by ?? null, processedAt: status === 'PROCESSED' ? new Date() : null },
      });
    }
    return this.recomputeRefunds(paymentRowId, `refund ${r.id} ${status.toLowerCase()}`);
  }

  private async recomputeRefunds(paymentRowId: string, note: string) {
    const p = await this.prisma.payment.findUniqueOrThrow({ where: { id: paymentRowId }, include: { refunds: true } });
    const done = p.refunds.filter((x) => x.status === 'PROCESSED').reduce((s, x) => s + x.amountPaise, 0n);
    let status = p.status;
    if (done >= p.amountPaise) status = 'REFUNDED';
    else if (done > 0n && RANK[p.status] >= RANK.CAPTURED) status = 'PARTIALLY_REFUNDED';
    await this.prisma.payment.update({ where: { id: p.id }, data: { refundedPaise: done, status } });
    if (done > p.refundedPaise) {
      const b = await this.prisma.booking.findUniqueOrThrow({ where: { id: p.bookingId }, include: { supplier: true } });
      await this.prisma.notification.create({ data: { userId: b.supplier.userId, type: 'PAYMENT', title: 'Refund processed', body: `${formatINR(Number(done - p.refundedPaise))} refunded for ${b.code}. Banks can take 5–7 working days to show it.` } });
    }
    return `${note}; refunded ${formatINR(Number(done))} of ${formatINR(Number(p.amountPaise))}`;
  }

  /** Admin: refund through the Razorpay API. Records the refund as Razorpay reports it (usually pending first). */
  async refund(adminId: string, paymentId: string, input: RefundInput): Promise<PaymentRecord> {
    this.requireEnabled();
    const p = await this.prisma.payment.findUnique({ where: { id: paymentId }, include: { refunds: true, booking: { select: { code: true } } } });
    if (!p) throw new NotFoundException('Payment not found');
    if (!p.razorpayPaymentId || (p.status !== 'CAPTURED' && p.status !== 'PARTIALLY_REFUNDED')) {
      throw new ConflictException({ message: 'Only captured payments can be refunded', code: 'NOT_REFUNDABLE' });
    }
    const committed = p.refunds.filter((x) => x.status !== 'FAILED').reduce((s, x) => s + x.amountPaise, 0n);
    const left = p.amountPaise - committed;
    const amount = input.amount != null ? BigInt(Math.round(input.amount * 100)) : left;
    if (amount <= 0n || amount > left) throw new BadRequestException({ message: `You can refund up to ${formatINR(Number(left))}`, code: 'REFUND_TOO_LARGE' });
    let r: RzpRefund;
    try {
      r = await this.rzp.refund(p.razorpayPaymentId, Number(amount), `${p.booking.code}-R${p.refunds.length + 1}`, { reason: input.reason, bookingCode: p.booking.code });
    } catch (e) {
      throw this.upstream(e, 'create the refund');
    }
    await this.applyRefund(p.id, r, { reason: input.reason, by: adminId });
    return this.record(p.id);
  }

  /** Admin: read the order's payments back from Razorpay (for when a webhook was missed). */
  async sync(paymentId: string): Promise<PaymentRecord> {
    this.requireEnabled();
    const p = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!p) throw new NotFoundException('Payment not found');
    let items: RzpPayment[];
    try {
      items = (await this.rzp.orderPayments(p.razorpayOrderId)).items ?? [];
    } catch (e) {
      throw this.upstream(e, 'read the payment');
    }
    // Paid attempts first, so a failed retry can't hide them.
    for (const e of items.sort((a, b) => (b.status === 'captured' ? 1 : 0) - (a.status === 'captured' ? 1 : 0))) await this.apply(p.id, e, 'admin sync');
    return this.record(p.id);
  }

  private upstream(e: unknown, what: string) {
    if (e instanceof RazorpayError) {
      this.log.warn(`Razorpay: could not ${what}: ${e.status} ${e.message}`);
      return new BadGatewayException({ message: `Razorpay could not ${what}: ${e.message}`, code: 'RAZORPAY_ERROR' });
    }
    return e as Error;
  }

  // ------------------------------------------------------------------ history

  async mine(userId: string): Promise<PaymentRecord[]> {
    const rows = await this.prisma.payment.findMany({
      where: { booking: { supplier: { userId } }, status: { not: 'CREATED' } },
      include: paymentInclude,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map(toPaymentRecord);
  }

  async adminList(q: AdminPaymentsQuery): Promise<Paginated<PaymentRecord> & { config: PaymentsConfig; refundsNeeded: number }> {
    const where: Prisma.PaymentWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.search ? { OR: [{ booking: { code: { contains: q.search, mode: 'insensitive' } } }, { razorpayOrderId: { contains: q.search } }, { razorpayPaymentId: { contains: q.search } }] } : {}),
    };
    const [rows, total, refundsNeeded] = await Promise.all([
      this.prisma.payment.findMany({ where, include: paymentInclude, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.prisma.payment.count({ where }),
      this.prisma.payment.count({ where: { status: { in: ['CAPTURED', 'PARTIALLY_REFUNDED'] }, booking: { status: 'CANCELLED' } } }),
    ]);
    return { items: rows.map(toPaymentRecord), total, page: q.page, pageSize: q.pageSize, config: this.config(), refundsNeeded };
  }

  async adminEvents(): Promise<AdminPaymentEventRow[]> {
    const rows = await this.prisma.paymentEvent.findMany({ orderBy: { receivedAt: 'desc' }, take: 100, include: { payment: { select: { booking: { select: { code: true } } } } } });
    return rows.map((e) => ({ id: e.id, event: e.event, razorpayPaymentId: e.razorpayPaymentId, razorpayOrderId: e.razorpayOrderId, bookingCode: e.payment?.booking.code ?? null, outcome: e.outcome, receivedAt: e.receivedAt.toISOString() }));
  }
}
