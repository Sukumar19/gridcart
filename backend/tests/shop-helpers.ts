import type { Express } from 'express';
import request from 'supertest';
import sharp from 'sharp';
import { expect } from 'vitest';
import { CART_COOKIE } from '../src/lib/cookies';
import { prisma } from '../src/lib/prisma';
import { createProduct, TEST_PASSWORD } from './helpers';

export const ORIGIN = 'http://localhost:3000';
export const UNKNOWN_ID = '3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f';

// One browser: cookies are kept between requests, and writes carry the trusted Origin the real frontend sends.
export function visitor(app: Express) {
  const agent = request.agent(app);
  return {
    get: (url: string) => agent.get(url),
    post: (url: string) => agent.post(url).set('Origin', ORIGIN),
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
