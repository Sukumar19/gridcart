import type { Express } from 'express';
import { createHmac } from 'node:crypto';
import request from 'supertest';
import sharp from 'sharp';
import { expect } from 'vitest';
import { CART_COOKIE } from '../src/lib/cookies';
import { prisma } from '../src/lib/prisma';
import type { FakeGateway } from './fake-gateway';
import { createProduct, TEST_PASSWORD } from './helpers';

export const ORIGIN = 'http://localhost:3000';
export const UNKNOWN_ID = '3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f';

// One browser: cookies are kept between requests, and writes carry the trusted Origin the real frontend sends.
export function visitor(app: Express) {
  const agent = request.agent(app);
  return {
    get: (url: string) => agent.get(url),
    post: (url: string) => agent.post(url).set('Origin', ORIGIN),
    put: (url: string) => agent.put(url).set('Origin', ORIGIN),
    patch: (url: string) => agent.patch(url).set('Origin', ORIGIN),
    delete: (url: string) => agent.delete(url).set('Origin', ORIGIN),
    login: async (email: string) => {
      const res = await agent.post('/api/auth/login').set('Origin', ORIGIN).send({ email, password: TEST_PASSWORD });
      expect(res.status).toBe(200);
      return res;
    },
  };
}
export type Visitor = ReturnType<typeof visitor>;

export const png = (width = 60, height = 40) => sharp({ create: { width, height, channels: 3, background: '#fa6903' } }).png().toBuffer();

export const upload = async (who: Visitor, data?: Buffer, opts: { name?: string; type?: string } = {}) =>
  who.post('/api/cart/photos').attach('photo', data ?? (await png()), { filename: opts.name ?? 'me.png', contentType: opts.type ?? 'image/png' });

export const variantOf = (productId: string) => prisma.productVariant.findFirstOrThrow({ where: { productId }, orderBy: { sku: 'asc' } });

// An ACTIVE product with a GST rate (18 unless told otherwise) and the id of its first variant.
export async function product(spec: Partial<Parameters<typeof createProduct>[0]> & { gst?: string | null; maxPhotos?: number } = {}) {
  const { gst, maxPhotos, ...rest } = spec;
  const p = await createProduct({ name: 'Lamp', status: 'ACTIVE', ...rest });
  await prisma.product.update({ where: { id: p.id }, data: { gstRate: gst === undefined ? '18' : gst, ...(maxPhotos && { maxCustomImages: maxPhotos }) } });
  return { ...p, variantId: (await variantOf(p.id)).id };
}

export const cartCookieOf = (res: request.Response) =>
  (res.headers['set-cookie'] as unknown as string[] | undefined)?.find((c) => c.startsWith(`${CART_COOKIE}=`));

// What Razorpay Checkout would send back after a payment: HMAC of "<order id>|<payment id>" with the key secret.
export const signPayment = (gatewayOrderId: string, paymentId: string) =>
  createHmac('sha256', process.env.RAZORPAY_KEY_SECRET!).update(`${gatewayOrderId}|${paymentId}`).digest('hex');

// A valid checkout request for the tests that only care about what happens after the order exists.
export const checkoutBody = () => ({
  contact: { email: 'Buyer@Example.com', phone: '98765 43210' },
  address: {
    recipientName: 'Asha Raman',
    phone: '9123456780',
    line1: '12/15 Mannappan Lane',
    city: 'Chennai',
    state: 'Tamil Nadu',
    postalCode: '600021',
  },
});

// A guest buys one product and pays through the fake gateway, using the same endpoints as the real page.
// Price 300 with one unit gives a total of 340.00, because shipping is 40 below the free threshold.
export async function placePaidOrder(
  app: Express,
  gateway: FakeGateway,
  opts: { name?: string; price?: number; stock?: number; qty?: number; track?: boolean; method?: string; categories?: string[] } = {},
) {
  const p = await product({
    name: opts.name ?? 'Lamp',
    categories: opts.categories,
    variants: [{ price: opts.price ?? 300, stock: opts.stock ?? 10, track: opts.track ?? true }],
  });
  const guest = visitor(app);
  await guest.post('/api/cart/items').send({ variantId: p.variantId, quantity: opts.qty ?? 1 });
  const placed = await guest.post('/api/checkout').send(checkoutBody());
  expect(placed.status).toBe(201);
  const { order, trackingToken } = placed.body as { order: { id: string; number: string }; trackingToken: string };

  const started = await guest.post(`/api/orders/${order.id}/pay`).set('X-Order-Token', trackingToken);
  const gatewayOrderId = started.body.payment.gatewayOrderId as string;
  const payment = gateway.pay(gatewayOrderId, { method: opts.method });
  const signature = signPayment(gatewayOrderId, payment.id);
  const verified = await guest
    .post(`/api/orders/${order.id}/verify`)
    .set('X-Order-Token', trackingToken)
    .send({ razorpay_order_id: gatewayOrderId, razorpay_payment_id: payment.id, razorpay_signature: signature });
  expect(verified.status).toBe(200);
  expect(verified.body.order.status).toBe('PAID');

  return { orderId: order.id, number: order.number, productId: p.id, variantId: p.variantId, gatewayOrderId, gatewayPaymentId: payment.id, token: trackingToken };
}
