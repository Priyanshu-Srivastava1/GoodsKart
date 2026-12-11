import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../../config/config';

/** Fields of Razorpay's payment entity that GoodsKart reads. */
export interface RzpPayment {
  id: string;
  entity: 'payment';
  amount: number;
  currency: string;
  status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';
  order_id: string | null;
  method?: string | null;
  amount_refunded?: number;
  refund_status?: 'partial' | 'full' | null;
  captured?: boolean;
  error_code?: string | null;
  error_description?: string | null;
}

export interface RzpOrder {
  id: string;
  amount: number;
  currency: string;
  receipt: string | null;
  status: 'created' | 'attempted' | 'paid';
}

export interface RzpRefund {
  id: string;
  payment_id: string;
  amount: number;
  status: 'pending' | 'processed' | 'failed';
}

export class RazorpayError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

export type KeyMode = 'test' | 'live' | null;

export function keyMode(keyId = config.razorpay.keyId): KeyMode {
  if (keyId.startsWith('rzp_test_')) return 'test';
  if (keyId.startsWith('rzp_live_')) return 'live';
  return null;
}

/** Both keys set, and a test key (or live explicitly allowed). */
export function razorpayEnabled(): boolean {
  const r = config.razorpay;
  const mode = keyMode();
  return !!r.keyId && !!r.keySecret && (mode === 'test' || (mode === 'live' && r.allowLive));
}

const safeEqualHex = (a: string, b: string) => {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Standard Checkout signature: HMAC-SHA256(order_id + "|" + payment_id, key_secret). */
export function checkoutSignatureValid(orderId: string, paymentId: string, signature: string, secret = config.razorpay.keySecret): boolean {
  if (!secret) return false;
  const expected = createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
  return safeEqualHex(expected, signature.toLowerCase());
}

/** Webhook signature: HMAC-SHA256(raw request body, webhook secret), in the X-Razorpay-Signature header. */
export function webhookSignatureValid(rawBody: Buffer, signature: string, secret = config.razorpay.webhookSecret): boolean {
  if (!secret || !signature) return false;
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
  return safeEqualHex(expected, signature.toLowerCase());
}

/** Minimal Razorpay REST client (orders, payments, refunds). Server side only: the key secret never leaves the API. */
@Injectable()
export class RazorpayClient {
  private async call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    if (!razorpayEnabled()) throw new ServiceUnavailableException({ message: 'Online payments are not set up yet', code: 'PAYMENTS_NOT_CONFIGURED' });
    const auth = Buffer.from(`${config.razorpay.keyId}:${config.razorpay.keySecret}`).toString('base64');
    let res: Response;
    try {
      res = await fetch(`${config.razorpay.apiBase}${path}`, {
        method,
        headers: { Authorization: `Basic ${auth}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15_000),
      });
    } catch (e) {
      throw new RazorpayError(0, `Could not reach Razorpay: ${(e as Error).message}`);
    }
    const data = (await res.json().catch(() => ({}))) as { error?: { code?: string; description?: string } } & T;
    if (!res.ok) throw new RazorpayError(res.status, data.error?.description ?? `Razorpay error ${res.status}`, data.error?.code);
    return data;
  }

  createOrder(amountPaise: number, receipt: string, notes: Record<string, string>) {
    return this.call<RzpOrder>('POST', '/v1/orders', { amount: amountPaise, currency: 'INR', receipt, notes });
  }

  fetchPayment(paymentId: string) {
    return this.call<RzpPayment>('GET', `/v1/payments/${encodeURIComponent(paymentId)}`);
  }

  orderPayments(orderId: string) {
    return this.call<{ items: RzpPayment[] }>('GET', `/v1/orders/${encodeURIComponent(orderId)}/payments`);
  }

  refund(paymentId: string, amountPaise: number, receipt: string, notes: Record<string, string>) {
    return this.call<RzpRefund>('POST', `/v1/payments/${encodeURIComponent(paymentId)}/refund`, { amount: amountPaise, speed: 'normal', receipt, notes });
  }
}
