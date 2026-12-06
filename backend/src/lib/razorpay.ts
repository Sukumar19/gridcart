import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { env } from '../config/env';
import { HttpError } from '../utils/http-error';

// Everything the shop needs from Razorpay sits behind this interface, so tests can use an in-memory fake.
export interface GatewayPayment {
  id: string;
  orderId: string | null;
  amount: number;
  currency: string;
  status: string;
  method: string | null;
  errorCode: string | null;
  errorDescription: string | null;
}

export interface GatewayRefund {
  id: string;
  status: string;
}

export interface GatewayRefundDetail extends GatewayRefund {
  paymentId: string;
  amount: number;
}

export interface PaymentGateway {
  createOrder(input: { amountPaise: number; currency: string; receipt: string; notes: Record<string, string> }): Promise<{ id: string }>;
  fetchPayment(paymentId: string): Promise<GatewayPayment>;
  fetchOrderPayments(gatewayOrderId: string): Promise<GatewayPayment[]>;
  capturePayment(paymentId: string, amountPaise: number, currency: string): Promise<GatewayPayment>;
  refundPayment(paymentId: string, input: { amountPaise: number; idempotencyKey: string; notes?: Record<string, string> }): Promise<GatewayRefund>;
  fetchRefund(refundId: string): Promise<GatewayRefundDetail>;
}

export class GatewayError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'GatewayError';
  }
}

const rawPayment = z.looseObject({
  id: z.string(),
  order_id: z.string().nullish(),
  amount: z.number().int(),
  currency: z.string(),
  status: z.string(),
  method: z.string().nullish(),
  error_code: z.string().nullish(),
  error_description: z.string().nullish(),
});

// Used for gateway responses and for the payment inside a webhook; anything that does not look like a payment is refused.
export function parseGatewayPayment(raw: unknown): GatewayPayment | null {
  const parsed = rawPayment.safeParse(raw);
  if (!parsed.success) return null;
  const p = parsed.data;
  return {
    id: p.id,
    orderId: p.order_id ?? null,
    amount: p.amount,
    currency: p.currency,
    status: p.status,
    method: p.method ?? null,
    errorCode: p.error_code || null,
    errorDescription: p.error_description || null,
  };
}

const rawRefund = z.looseObject({ id: z.string(), status: z.string() });
const rawRefundDetail = z.looseObject({ id: z.string(), status: z.string(), payment_id: z.string(), amount: z.number().int() });

export function createRazorpayGateway(keyId: string, keySecret: string): PaymentGateway {
  const authorization = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;

  async function call(method: 'GET' | 'POST', path: string, body?: unknown, headers: Record<string, string> = {}): Promise<unknown> {
    let response: Response;
    try {
      response = await fetch(`https://api.razorpay.com/v1${path}`, {
        method,
        headers: { Authorization: authorization, 'Content-Type': 'application/json', ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new GatewayError('The payment service could not be reached');
    }
    const data: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const description = (data as { error?: { description?: unknown } } | null)?.error?.description;
      throw new GatewayError(typeof description === 'string' ? description : `The payment service answered ${response.status}`, response.status);
    }
    return data;
  }

  const payment = (data: unknown) => {
    const parsed = parseGatewayPayment(data);
    if (!parsed) throw new GatewayError('The payment service sent an unexpected answer');
    return parsed;
  };

  return {
    async createOrder(input) {
      const data = await call('POST', '/orders', { amount: input.amountPaise, currency: input.currency, receipt: input.receipt, notes: input.notes });
      const parsed = z.looseObject({ id: z.string() }).safeParse(data);
      if (!parsed.success) throw new GatewayError('The payment service sent an unexpected answer');
      return { id: parsed.data.id };
    },
    async fetchPayment(paymentId) {
      return payment(await call('GET', `/payments/${encodeURIComponent(paymentId)}`));
    },
    async fetchOrderPayments(gatewayOrderId) {
      const data = await call('GET', `/orders/${encodeURIComponent(gatewayOrderId)}/payments`);
      const items = z.looseObject({ items: z.array(z.unknown()) }).safeParse(data);
      if (!items.success) throw new GatewayError('The payment service sent an unexpected answer');
      return items.data.items.map(payment);
    },
    async capturePayment(paymentId, amountPaise, currency) {
      return payment(await call('POST', `/payments/${encodeURIComponent(paymentId)}/capture`, { amount: amountPaise, currency }));
    },
    async refundPayment(paymentId, input) {
      // The idempotency key makes a retried request create the refund only once.
      const data = await call(
        'POST',
        `/payments/${encodeURIComponent(paymentId)}/refund`,
        { amount: input.amountPaise, speed: 'normal', notes: input.notes },
        { 'X-Refund-Idempotency': input.idempotencyKey },
      );
      const parsed = rawRefund.safeParse(data);
      if (!parsed.success) throw new GatewayError('The payment service sent an unexpected answer');
      return { id: parsed.data.id, status: parsed.data.status };
    },
    async fetchRefund(refundId) {
      const parsed = rawRefundDetail.safeParse(await call('GET', `/refunds/${encodeURIComponent(refundId)}`));
      if (!parsed.success) throw new GatewayError('The payment service sent an unexpected answer');
      return { id: parsed.data.id, status: parsed.data.status, paymentId: parsed.data.payment_id, amount: parsed.data.amount };
    },
  };
}

// undefined = use the configured keys; null = payments switched off. Tests install a fake here.
let override: PaymentGateway | null | undefined;
let configured: PaymentGateway | undefined;

export function setPaymentGateway(gateway: PaymentGateway | null | undefined) {
  override = gateway;
}

export function getGatewayIfConfigured(): PaymentGateway | null {
  if (override !== undefined) return override;
  // Tests must never reach the real service, even when keys exist on the machine.
  if (env.NODE_ENV === 'test') return null;
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return null;
  configured ??= createRazorpayGateway(env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET);
  return configured;
}

export function getGateway(): PaymentGateway {
  const gateway = getGatewayIfConfigured();
  if (!gateway) throw new HttpError(503, 'PAYMENTS_NOT_CONFIGURED', 'Online payment is not available right now');
  return gateway;
}

const hmacHex = (secret: string, message: string | Buffer) => createHmac('sha256', secret).update(message).digest('hex');

function sameHex(expected: string, received: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(received, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

// Razorpay signs "<order id>|<payment id>" with the key secret. The order id must be the one stored on our server.
export function verifyCheckoutSignature(gatewayOrderId: string, paymentId: string, signature: string): boolean {
  if (!env.RAZORPAY_KEY_SECRET) throw new HttpError(503, 'PAYMENTS_NOT_CONFIGURED', 'Online payment is not available right now');
  return sameHex(hmacHex(env.RAZORPAY_KEY_SECRET, `${gatewayOrderId}|${paymentId}`), signature);
}

// Webhooks are signed over the exact bytes received, so the body must not be parsed first.
export function verifyWebhookSignature(rawBody: Buffer, signature: string | undefined): boolean {
  if (!env.RAZORPAY_WEBHOOK_SECRET || !signature) return false;
  return sameHex(hmacHex(env.RAZORPAY_WEBHOOK_SECRET, rawBody), signature);
}
