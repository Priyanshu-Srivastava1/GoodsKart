import { Body, Controller, Get, Headers, HttpCode, HttpException, Module, Param, ParseUUIDPipe, Post, Query, Req, Res, type RawBodyRequest } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { AdminPaymentEventRow, BookingPaymentState, CheckoutStart, PaymentRecord, PaymentsConfig } from '@goodskart/shared-types';
import { adminPaymentsQuerySchema, checkoutVerifySchema, refundSchema, type AdminPaymentsQuery, type CheckoutVerifyInput, type RefundInput } from '@goodskart/validation';
import { z } from 'zod';
import { CurrentUser, Public, Roles, type AuthUser } from '../../common/auth';
import { ZodPipe } from '../../common/zod.pipe';
import { checkoutPage, messagePage } from './checkout-page';
import { PaymentsService } from './payments.service';
import { RazorpayClient } from './razorpay.client';

const Id = new ParseUUIDPipe();
const checkoutBody = z.object({ returnUrl: z.string().max(300).optional() });
const apiOrigin = (req: Request) => `${req.protocol}://${req.get('host')}/api/v1`;

@Controller()
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  /** Signed-in apps: are payments switched on, and in which mode? No keys are returned. */
  @Get('payments/config')
  config(): PaymentsConfig {
    return this.payments.config();
  }

  @Get('bookings/:id/payment')
  @Roles('SUPPLIER')
  state(@CurrentUser() u: AuthUser, @Param('id', Id) id: string): Promise<BookingPaymentState> {
    return this.payments.bookingState(u.sub, id);
  }

  /** Creates the Razorpay order on the server and returns the hosted checkout link. */
  @Post('bookings/:id/payment/checkout')
  @Roles('SUPPLIER')
  start(@CurrentUser() u: AuthUser, @Param('id', Id) id: string, @Body(new ZodPipe(checkoutBody)) body: { returnUrl?: string }, @Req() req: Request): Promise<CheckoutStart> {
    return this.payments.startCheckout(u.sub, id, body.returnUrl, apiOrigin(req));
  }

  /** For a native Razorpay SDK (dev build): send the success response for signature verification. */
  @Post('payments/verify')
  @Roles('SUPPLIER')
  verify(@CurrentUser() u: AuthUser, @Body(new ZodPipe(checkoutVerifySchema)) body: CheckoutVerifyInput): Promise<PaymentRecord> {
    return this.payments.verifySignature(u.sub, body);
  }

  @Get('me/payments')
  @Roles('SUPPLIER')
  mine(@CurrentUser() u: AuthUser): Promise<PaymentRecord[]> {
    return this.payments.mine(u.sub);
  }

  // ---- hosted checkout (opened in a browser, authorised by the short-lived link token)

  @Public()
  @Get('payments/checkout')
  async page(@Query('t') t: string, @Req() req: Request, @Res() res: Response) {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' }).type('html');
    try {
      const ctx = await this.payments.checkoutContext(String(t ?? ''));
      res.send(checkoutPage({ ...ctx, verifyUrl: `${apiOrigin(req)}/payments/checkout/verify?t=${encodeURIComponent(t)}` }));
    } catch (e) {
      const status = e instanceof HttpException ? e.getStatus() : 500;
      const r = e instanceof HttpException ? (e.getResponse() as { message?: string }) : {};
      res.status(status).send(messagePage('Payment link not available', typeof r === 'object' && r.message ? r.message : 'Go back to the GoodsKart app and try again.'));
    }
  }

  @Public()
  @Post('payments/checkout/verify')
  @HttpCode(200)
  verifyCheckout(@Query('t') t: string, @Body(new ZodPipe(checkoutVerifySchema)) body: CheckoutVerifyInput): Promise<PaymentRecord> {
    return this.payments.verifyFromCheckout(String(t ?? ''), body);
  }

  /** Razorpay webhook (Dashboard → Webhooks). Signature checked over the raw body. */
  @Public()
  @Post('payments/webhook')
  @HttpCode(200)
  webhook(@Req() req: RawBodyRequest<Request>, @Headers('x-razorpay-signature') sig?: string, @Headers('x-razorpay-event-id') eventId?: string) {
    return this.payments.webhook(req.rawBody, sig, eventId);
  }
}

@Controller('admin/payments')
@Roles('ADMIN')
export class AdminPaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get()
  list(@Query(new ZodPipe(adminPaymentsQuerySchema)) q: AdminPaymentsQuery) {
    return this.payments.adminList(q);
  }

  @Get('events')
  events(): Promise<AdminPaymentEventRow[]> {
    return this.payments.adminEvents();
  }

  @Post(':id/refunds')
  refund(@CurrentUser() u: AuthUser, @Param('id', Id) id: string, @Body(new ZodPipe(refundSchema)) body: RefundInput): Promise<PaymentRecord> {
    return this.payments.refund(u.sub, id, body);
  }

  @Post(':id/sync')
  @HttpCode(200)
  sync(@Param('id', Id) id: string): Promise<PaymentRecord> {
    return this.payments.sync(id);
  }
}

@Module({ controllers: [PaymentsController, AdminPaymentsController], providers: [PaymentsService, RazorpayClient] })
export class PaymentsModule {}
