import { Body, Controller, Get, Headers, HttpCode, HttpException, Module, Param, ParseUUIDPipe, Post, Put, Query, Req, Res, type RawBodyRequest } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { AdminPaymentEventRow, BookingPaymentState, CheckoutStart, DriverUpi, FarePayment, PaymentRecord, PaymentsConfig } from '@goodskart/shared-types';
import { adminPaymentsQuerySchema, checkoutVerifySchema, driverUpiSchema, fareMethodSchema, refundSchema, type AdminPaymentsQuery, type CheckoutVerifyInput, type DriverUpiInput, type FareMethodInput, type RefundInput } from '@goodskart/validation';
import { z } from 'zod';
import { CurrentUser, Public, Roles, type AuthUser } from '../../common/auth';
import { ZodPipe } from '../../common/zod.pipe';
import { checkoutPage, messagePage } from './checkout-page';
import { FareService } from './fare.service';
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
      res.status(status).send(messagePage('Payment link not available', typeof r === 'object' && r.message ? r.message : 'Go back to the Apna Vahaan app and try again.'));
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

/** Fare paid straight to the driver: their UPI QR, or cash. */
@Controller()
export class FareController {
  constructor(private readonly fare: FareService) {}

  @Get('bookings/:id/fare')
  @Roles('SUPPLIER', 'DRIVER')
  get(@CurrentUser() u: AuthUser, @Param('id', Id) id: string): Promise<FarePayment> {
    return this.fare.get(u.sub, id);
  }

  @Post('bookings/:id/fare/method')
  @HttpCode(200)
  @Roles('SUPPLIER')
  choose(@CurrentUser() u: AuthUser, @Param('id', Id) id: string, @Body(new ZodPipe(fareMethodSchema)) body: FareMethodInput): Promise<FarePayment> {
    return this.fare.choose(u.sub, id, body.method);
  }

  @Post('bookings/:id/fare/paid')
  @HttpCode(200)
  @Roles('SUPPLIER')
  paid(@CurrentUser() u: AuthUser, @Param('id', Id) id: string): Promise<FarePayment> {
    return this.fare.customerPaid(u.sub, id);
  }

  @Post('bookings/:id/fare/received')
  @HttpCode(200)
  @Roles('DRIVER')
  received(@CurrentUser() u: AuthUser, @Param('id', Id) id: string, @Body(new ZodPipe(fareMethodSchema)) body: FareMethodInput): Promise<FarePayment> {
    return this.fare.received(u.sub, id, body.method);
  }

  @Get('me/driver/upi')
  @Roles('DRIVER')
  upi(@CurrentUser() u: AuthUser): Promise<DriverUpi> {
    return this.fare.driverUpi(u.sub);
  }

  /** An empty upiId removes it. */
  @Put('me/driver/upi')
  @Roles('DRIVER')
  saveUpi(@CurrentUser() u: AuthUser, @Body(new ZodPipe(driverUpiSchema)) body: DriverUpiInput): Promise<DriverUpi> {
    return this.fare.saveDriverUpi(u.sub, body.upiId || null);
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

@Module({ controllers: [PaymentsController, FareController, AdminPaymentsController], providers: [PaymentsService, FareService, RazorpayClient] })
export class PaymentsModule {}
