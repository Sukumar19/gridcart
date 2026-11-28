import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import sharp from 'sharp';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { CART_COOKIE } from '../src/lib/cookies';
import { prisma } from '../src/lib/prisma';
import { privateRoot } from '../src/lib/storage/private';
import { closeDatabase, createCatalogGroups, createProduct, createUser, resetDatabase, TEST_PASSWORD } from './helpers';

const ORIGIN = 'http://localhost:3000';
const UNKNOWN_ID = '3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f';

let app: ReturnType<typeof createApp>;

// One browser: cookies are kept between requests, and writes carry the trusted Origin the real frontend sends.
function visitor() {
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
type Visitor = ReturnType<typeof visitor>;

const png = (width = 60, height = 40) => sharp({ create: { width, height, channels: 3, background: '#fa6903' } }).png().toBuffer();

const upload = async (who: Visitor, data?: Buffer, opts: { name?: string; type?: string } = {}) =>
  who.post('/api/cart/photos').attach('photo', data ?? (await png()), { filename: opts.name ?? 'me.png', contentType: opts.type ?? 'image/png' });

const variantOf = (productId: string) => prisma.productVariant.findFirstOrThrow({ where: { productId }, orderBy: { sku: 'asc' } });

async function product(spec: Partial<Parameters<typeof createProduct>[0]> & { gst?: string | null; maxPhotos?: number } = {}) {
  const { gst, maxPhotos, ...rest } = spec;
  const p = await createProduct({ name: 'Lamp', status: 'ACTIVE', ...rest });
  await prisma.product.update({ where: { id: p.id }, data: { gstRate: gst === undefined ? '18' : gst, ...(maxPhotos && { maxCustomImages: maxPhotos }) } });
  return { ...p, variantId: (await variantOf(p.id)).id };
}

const cartCookieOf = (res: request.Response) =>
  (res.headers['set-cookie'] as unknown as string[] | undefined)?.find((c) => c.startsWith(`${CART_COOKIE}=`));

beforeEach(async () => {
  app = createApp();
  await resetDatabase();
  await createCatalogGroups();
  await prisma.storeSetting.create({ data: { key: 'shipping', value: { flat_fee: 40, free_above: 499, currency: 'INR' } } });
});

afterAll(async () => {
  await rm(privateRoot, { recursive: true, force: true });
  await closeDatabase();
});

describe('reading the cart', () => {
  it('is empty for a new visitor and does not create a cart or cookie', async () => {
    const res = await visitor().get('/api/cart');
    expect(res.status).toBe(200);
    expect(res.body.cart.items).toEqual([]);
    expect(res.body.cart.summary).toMatchObject({ itemCount: 0, subtotal: '0.00', shipping: '0.00', total: '0.00', canCheckout: false });
    expect(cartCookieOf(res)).toBeUndefined();
    expect(await prisma.cart.count()).toBe(0);
  });

  it('is never cached', async () => {
    expect((await visitor().get('/api/cart')).headers['cache-control']).toBe('no-store');
  });
});

describe('adding items as a guest', () => {
  it('creates a cart on the first item and remembers the visitor with a private cookie', async () => {
    const p = await product({ name: 'Heart Lamp', variants: [{ price: 799, compareAt: 999 }], images: 1 });
    const guest = visitor();
    const res = await guest.post('/api/cart/items').send({ variantId: p.variantId, quantity: 2 });

    expect(res.status).toBe(201);
    const cookie = cartCookieOf(res)!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);

    const [item] = res.body.cart.items;
    expect(item).toMatchObject({
      quantity: 2,
      unitPrice: '799.00',
      compareAtPrice: '999.00',
      lineTotal: '1598.00',
      product: { name: 'Heart Lamp', isCustomizable: false },
      availability: { ok: true },
    });
    expect(item.product.imageUrl).toMatch(/^http:\/\/api\.test\/media\//);
    expect(item.variant.sku).toBeDefined();

    // Only a hash is stored, so a database leak cannot be used to take over a cart.
    const token = cookie.split(';')[0]!.split('=')[1]!;
    const stored = await prisma.cart.findFirstOrThrow();
    expect(stored.guestTokenHash).toHaveLength(64);
    expect(stored.guestTokenHash).not.toBe(token);

    expect((await guest.get('/api/cart')).body.cart.items).toHaveLength(1);
  });

  it('merges repeated adds of the same variant into one line', async () => {
    const p = await product();
    const guest = visitor();
    await guest.post('/api/cart/items').send({ variantId: p.variantId, quantity: 1 });
    const res = await guest.post('/api/cart/items').send({ variantId: p.variantId, quantity: 3 });

    expect(res.body.cart.items).toHaveLength(1);
    expect(res.body.cart.items[0].quantity).toBe(4);
    expect(res.body.cart.summary.itemCount).toBe(4);
  });

  it('does not create a cart when the request is refused', async () => {
    const guest = visitor();
    const res = await guest.post('/api/cart/items').send({ variantId: UNKNOWN_ID, quantity: 1 });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOT_AVAILABLE');
    expect(cartCookieOf(res)).toBeUndefined();
    expect(await prisma.cart.count()).toBe(0);
  });

  it('refuses unknown fields so a price can never come from the browser', async () => {
    const p = await product();
    const res = await visitor().post('/api/cart/items').send({ variantId: p.variantId, quantity: 1, price: 1 });
    expect(res.status).toBe(400);
  });

  it('refuses writes from an untrusted origin', async () => {
    const p = await product();
    const res = await request(app).post('/api/cart/items').set('Origin', 'https://evil.example').send({ variantId: p.variantId });
    expect(res.status).toBe(403);
  });
});

describe('quantity and stock rules', () => {
  it('limits quantity from 1 to 50 per line', async () => {
    const p = await product({ name: 'Plenty', variants: [{ track: false }] });
    const guest = visitor();
    expect((await guest.post('/api/cart/items').send({ variantId: p.variantId, quantity: 0 })).status).toBe(400);
    expect((await guest.post('/api/cart/items').send({ variantId: p.variantId, quantity: 51 })).status).toBe(400);

    await guest.post('/api/cart/items').send({ variantId: p.variantId, quantity: 30 });
    const over = await guest.post('/api/cart/items').send({ variantId: p.variantId, quantity: 21 });
    expect(over.status).toBe(409);
    expect(over.body.error.code).toBe('QUANTITY_LIMIT');
  });

  it('does not allow more than the stock, and says how many are left', async () => {
    const p = await product({ variants: [{ stock: 3 }] });
    const guest = visitor();
    const res = await guest.post('/api/cart/items').send({ variantId: p.variantId, quantity: 4 });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'INSUFFICIENT_STOCK', details: { available: 3 } });

    await guest.post('/api/cart/items').send({ variantId: p.variantId, quantity: 2 });
    const more = await guest.post('/api/cart/items').send({ variantId: p.variantId, quantity: 2 });
    expect(more.body.error.code).toBe('INSUFFICIENT_STOCK');
  });

  it('lets made-to-order items be added without a stock count', async () => {
    const p = await product({ variants: [{ track: false, stock: 0 }] });
    expect((await visitor().post('/api/cart/items').send({ variantId: p.variantId, quantity: 10 })).status).toBe(201);
  });

  it('refuses items that are not for sale', async () => {
    const draft = await product({ name: 'Draft', status: 'DRAFT' });
    const archived = await product({ name: 'Old', status: 'ARCHIVED' });
    const hidden = await product({ name: 'Hidden', variants: [{ active: false }] });
    for (const p of [draft, archived, hidden]) {
      const res = await visitor().post('/api/cart/items').send({ variantId: p.variantId });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('NOT_AVAILABLE');
    }
  });
});

describe('changing and removing lines', () => {
  it('changes a quantity, within the stock', async () => {
    const p = await product({ variants: [{ stock: 5 }] });
    const guest = visitor();
    const added = await guest.post('/api/cart/items').send({ variantId: p.variantId });
    const id = added.body.cart.items[0].id;

    const ok = await guest.patch(`/api/cart/items/${id}`).send({ quantity: 5 });
    expect(ok.body.cart.items[0].quantity).toBe(5);

    const tooMany = await guest.patch(`/api/cart/items/${id}`).send({ quantity: 6 });
    expect(tooMany.status).toBe(409);
    expect((await guest.get('/api/cart')).body.cart.items[0].quantity).toBe(5);
  });

  it('removes a line', async () => {
    const p = await product();
    const guest = visitor();
    const added = await guest.post('/api/cart/items').send({ variantId: p.variantId });
    const res = await guest.delete(`/api/cart/items/${added.body.cart.items[0].id}`);
    expect(res.status).toBe(200);
    expect(res.body.cart.items).toEqual([]);
  });

  it('never lets one visitor touch another visitor’s lines', async () => {
    const p = await product();
    const alice = visitor();
    const bob = visitor();
    const id = (await alice.post('/api/cart/items').send({ variantId: p.variantId })).body.cart.items[0].id;
    await bob.post('/api/cart/items').send({ variantId: p.variantId });

    expect((await bob.patch(`/api/cart/items/${id}`).send({ quantity: 9 })).status).toBe(404);
    expect((await bob.delete(`/api/cart/items/${id}`)).status).toBe(404);
    expect((await visitor().delete(`/api/cart/items/${id}`)).status).toBe(404);
    expect((await alice.get('/api/cart')).body.cart.items[0].quantity).toBe(1);
  });
});

describe('totals', () => {
  it('computes subtotal, shipping, the GST inside the prices and the free-shipping progress on the server', async () => {
    const a = await product({ name: 'A', variants: [{ price: 300 }], gst: '18' });
    const b = await product({ name: 'B', variants: [{ price: 199 }], gst: '0' });
    const guest = visitor();

    const first = await guest.post('/api/cart/items').send({ variantId: a.variantId });
    expect(first.body.cart.summary).toMatchObject({
      subtotal: '300.00',
      shipping: '40.00',
      taxIncluded: '45.76',
      total: '340.00',
      freeShipping: { threshold: '499.00', remaining: '199.00', achieved: false },
    });

    const second = await guest.post('/api/cart/items').send({ variantId: b.variantId });
    expect(second.body.cart.summary).toMatchObject({
      subtotal: '499.00',
      shipping: '0.00',
      total: '499.00',
      freeShipping: { remaining: '0.00', achieved: true },
    });
  });

  it('always uses the current price', async () => {
    const p = await product({ variants: [{ price: 300 }] });
    const guest = visitor();
    await guest.post('/api/cart/items').send({ variantId: p.variantId });
    await prisma.productVariant.update({ where: { id: p.variantId }, data: { price: '350.00' } });
    expect((await guest.get('/api/cart')).body.cart.summary.subtotal).toBe('350.00');
  });

  it('shows items that can no longer be bought with a warning, leaves them out of the totals and blocks checkout', async () => {
    const live = await product({ name: 'Live', variants: [{ price: 100 }] });
    const gone = await product({ name: 'Gone', variants: [{ price: 200 }] });
    const low = await product({ name: 'Low', variants: [{ price: 50, stock: 5 }] });
    const guest = visitor();
    await guest.post('/api/cart/items').send({ variantId: live.variantId });
    await guest.post('/api/cart/items').send({ variantId: gone.variantId });
    await guest.post('/api/cart/items').send({ variantId: low.variantId, quantity: 4 });

    await prisma.product.update({ where: { id: gone.id }, data: { status: 'ARCHIVED' } });
    await prisma.productVariant.update({ where: { id: low.variantId }, data: { stockQuantity: 2 } });

    const { cart } = (await guest.get('/api/cart')).body;
    const byName = Object.fromEntries(cart.items.map((i: { product: { name: string }; availability: unknown }) => [i.product.name, i.availability]));
    expect(byName.Live).toEqual({ ok: true });
    expect(byName.Gone).toMatchObject({ ok: false, reason: 'UNAVAILABLE' });
    expect(byName.Low).toMatchObject({ ok: false, reason: 'NOT_ENOUGH_STOCK', stockLeft: 2 });
    expect(cart.summary).toMatchObject({ subtotal: '100.00', issues: 2, canCheckout: false });
  });
});

describe('personalised gifts', () => {
  const personalised = (maxPhotos = 1) => product({ name: 'Photo Lamp', personalised: true, maxPhotos });

  it('needs a photo before it can be added', async () => {
    const p = await personalised();
    const res = await visitor().post('/api/cart/items').send({ variantId: p.variantId });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PHOTOS_REQUIRED');
    expect(res.body.error.details[0].field).toBe('designAssetIds');
  });

  it('is added with its photos, and every personalised add is its own line', async () => {
    const p = await personalised(2);
    const guest = visitor();
    const one = (await upload(guest)).body.photo.id;
    const two = (await upload(guest)).body.photo.id;
    const three = (await upload(guest)).body.photo.id;

    const first = await guest.post('/api/cart/items').send({ variantId: p.variantId, designAssetIds: [one, two] });
    expect(first.status).toBe(201);
    expect(first.body.cart.items[0].photos).toHaveLength(2);
    expect(first.body.cart.items[0].product.maxCustomImages).toBe(2);

    const second = await guest.post('/api/cart/items').send({ variantId: p.variantId, designAssetIds: [three] });
    expect(second.body.cart.items).toHaveLength(2);
  });

  it('refuses too many photos, photos from another cart, photos already used, and photos on ordinary gifts', async () => {
    const p = await personalised(1);
    const plain = await product({ name: 'Plain' });
    const guest = visitor();
    const other = visitor();
    const mine = (await upload(guest)).body.photo.id;
    const spare = (await upload(guest)).body.photo.id;
    const theirs = (await upload(other)).body.photo.id;

    expect((await guest.post('/api/cart/items').send({ variantId: p.variantId, designAssetIds: [mine, spare] })).body.error.code).toBe('PHOTOS_REQUIRED');
    expect((await guest.post('/api/cart/items').send({ variantId: p.variantId, designAssetIds: [theirs] })).body.error.code).toBe('INVALID_PHOTOS');
    expect((await guest.post('/api/cart/items').send({ variantId: plain.variantId, designAssetIds: [mine] })).body.error.code).toBe('PHOTOS_NOT_ALLOWED');

    expect((await guest.post('/api/cart/items').send({ variantId: p.variantId, designAssetIds: [mine] })).status).toBe(201);
    expect((await guest.post('/api/cart/items').send({ variantId: p.variantId, designAssetIds: [mine] })).body.error.code).toBe('INVALID_PHOTOS');
  });

  it('deletes the photos with the line', async () => {
    const p = await personalised();
    const guest = visitor();
    const photo = (await upload(guest)).body.photo.id;
    const added = await guest.post('/api/cart/items').send({ variantId: p.variantId, designAssetIds: [photo] });
    const stored = await prisma.designAsset.findUniqueOrThrow({ where: { id: photo } });
    await readFile(path.join(privateRoot, stored.publicId));

    await guest.delete(`/api/cart/items/${added.body.cart.items[0].id}`);
    expect(await prisma.designAsset.count()).toBe(0);
    await expect(readFile(path.join(privateRoot, stored.publicId))).rejects.toThrow();
  });
});

describe('uploading customer photos', () => {
  it('keeps the original file untouched and returns only what the page needs', async () => {
    const guest = visitor();
    const original = await png(1200, 900);
    const res = await upload(guest, original);

    expect(res.status).toBe(201);
    expect(res.body.photo).toMatchObject({ width: 1200, height: 900, mimeType: 'image/png', sizeBytes: original.length });
    expect(res.body.photo.previewUrl).toMatch(/^http:\/\/api\.test\/api\/photos\/[0-9a-f-]{36}\/file$/);
    expect(JSON.stringify(res.body)).not.toMatch(/publicId|private-uploads|\.png"/);
    expect(cartCookieOf(res)).toBeDefined();

    const stored = await prisma.designAsset.findFirstOrThrow();
    expect(stored.publicId).toMatch(/^[0-9a-f-]{36}\.png$/);
    expect(await readFile(path.join(privateRoot, stored.publicId))).toEqual(original);
  });

  it('is never reachable from the public photo folder', async () => {
    const guest = visitor();
    await upload(guest);
    const stored = await prisma.designAsset.findFirstOrThrow();
    expect((await request(app).get(`/media/${stored.publicId}`)).status).toBe(404);
    expect((await request(app).get(`/media/../private-uploads/${stored.publicId}`)).status).toBe(404);
  });

  it('refuses files that are not real JPG, PNG or WebP photos and creates nothing', async () => {
    const guest = visitor();
    const gif = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#fff' } }).gif().toBuffer();
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
    const truncated = (await png(400, 400)).subarray(0, 60);

    for (const data of [Buffer.from('just text'), gif, svg, truncated]) {
      const res = await upload(guest, data);
      expect(res.status, String(data.subarray(0, 8))).toBe(400);
      expect(res.body.error.code).toBe('INVALID_IMAGE');
    }
    expect(await prisma.designAsset.count()).toBe(0);
    expect(await prisma.cart.count()).toBe(0);
  });

  it('refuses another declared type, a huge file and a missing file', async () => {
    const guest = visitor();
    expect((await upload(guest, await png(), { name: 'x.gif', type: 'image/gif' })).status).toBe(415);
    expect((await upload(guest, Buffer.alloc(10 * 1024 * 1024 + 10, 1))).status).toBe(413);
    expect((await guest.post('/api/cart/photos').send({})).body.error.code).toBe('NO_FILE');
  });

  it('removes a photo that is not in the cart yet, but not one that is', async () => {
    const p = await product({ name: 'Photo Lamp', personalised: true });
    const guest = visitor();
    const loose = (await upload(guest)).body.photo.id;
    const used = (await upload(guest)).body.photo.id;
    await guest.post('/api/cart/items').send({ variantId: p.variantId, designAssetIds: [used] });

    expect((await guest.delete(`/api/cart/photos/${loose}`)).status).toBe(204);
    expect(await prisma.designAsset.count({ where: { id: loose } })).toBe(0);
    expect((await guest.delete(`/api/cart/photos/${used}`)).body.error.code).toBe('PHOTO_IN_USE');
    expect((await visitor().delete(`/api/cart/photos/${used}`)).status).toBe(404);
  });

  it('limits how many photos can wait unused', async () => {
    const guest = visitor();
    const cart = (await upload(guest)).status;
    expect(cart).toBe(201);
    const stored = await prisma.designAsset.findFirstOrThrow();
    await prisma.designAsset.createMany({
      data: Array.from({ length: 19 }, (_, i) => ({ cartId: stored.cartId!, url: `private:x${i}`, publicId: `x${i}`, mimeType: 'image/png', sizeBytes: 1 })),
    });
    expect((await upload(guest)).body.error.code).toBe('TOO_MANY_PHOTOS');
  });
});

describe('viewing a customer photo', () => {
  it('lets only the owner and an admin open it, with headers that keep it private', async () => {
    const owner = visitor();
    const photo = (await upload(owner, await png(80, 60))).body.photo;
    const route = new URL(photo.previewUrl).pathname;

    const mine = await owner.get(route);
    expect(mine.status).toBe(200);
    expect(mine.headers['content-type']).toBe('image/png');
    expect(mine.headers['cache-control']).toBe('private, no-store');
    expect(mine.headers['x-content-type-options']).toBe('nosniff');

    expect((await visitor().get(route)).status).toBe(404);
    expect((await request(app).get(route)).status).toBe(404);

    await createUser({ email: 'shopper@example.com' });
    const shopper = visitor();
    await shopper.login('shopper@example.com');
    expect((await shopper.get(route)).status).toBe(404);

    await createUser({ email: 'admin@example.com', role: 'ADMIN' });
    const admin = visitor();
    await admin.login('admin@example.com');
    expect((await admin.get(route)).status).toBe(200);
  });

  it('answers 404 for an unknown photo and 400 for a malformed id', async () => {
    const guest = visitor();
    expect((await guest.get(`/api/photos/${UNKNOWN_ID}/file`)).status).toBe(404);
    expect((await guest.get('/api/photos/not-an-id/file')).status).toBe(400);
  });
});

describe('signing in', () => {
  it('moves a guest cart into the account, merging matching lines and keeping photos', async () => {
    const plain = await product({ name: 'Plain', variants: [{ track: false }] });
    const lamp = await product({ name: 'Photo Lamp', personalised: true });
    await createUser({ email: 'ann@example.com' });

    const earlier = visitor();
    await earlier.login('ann@example.com');
    await earlier.post('/api/cart/items').send({ variantId: plain.variantId, quantity: 40 });

    const guest = visitor();
    await guest.post('/api/cart/items').send({ variantId: plain.variantId, quantity: 20 });
    const photo = (await upload(guest)).body.photo.id;
    await guest.post('/api/cart/items').send({ variantId: lamp.variantId, designAssetIds: [photo] });
    const spare = (await upload(guest)).body.photo.id;

    const login = await guest.login('ann@example.com');
    expect(cartCookieOf(login)).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect(await prisma.cart.count({ where: { guestTokenHash: { not: null } } })).toBe(0);

    const { cart } = (await guest.get('/api/cart')).body;
    const quantities = Object.fromEntries(cart.items.map((i: { product: { name: string }; quantity: number }) => [i.product.name, i.quantity]));
    expect(quantities).toEqual({ Plain: 50, 'Photo Lamp': 1 });
    expect(cart.items.find((i: { product: { name: string } }) => i.product.name === 'Photo Lamp').photos).toHaveLength(1);

    expect((await guest.get(`/api/photos/${spare}/file`)).status).toBe(200);
  });

  it('shows the same cart on another device once signed in', async () => {
    const p = await product();
    await createUser({ email: 'ann@example.com' });
    const phone = visitor();
    await phone.login('ann@example.com');
    await phone.post('/api/cart/items').send({ variantId: p.variantId, quantity: 2 });

    const laptop = visitor();
    await laptop.login('ann@example.com');
    expect((await laptop.get('/api/cart')).body.cart.items[0].quantity).toBe(2);
  });

  it('carries a guest cart into a newly registered account too', async () => {
    const p = await product({ variants: [{ track: false }] });
    const guest = visitor();
    await guest.post('/api/cart/items').send({ variantId: p.variantId, quantity: 3 });

    const res = await guest.post('/api/auth/register').send({ firstName: 'Neha', email: 'neha@example.com', password: TEST_PASSWORD });
    expect(res.status).toBe(201);
    expect((await guest.get('/api/cart')).body.cart.items[0].quantity).toBe(3);
    expect(await prisma.cart.count({ where: { user: { email: 'neha@example.com' } } })).toBe(1);
  });

  it('still signs in when the guest cookie is stale', async () => {
    await createUser({ email: 'ann@example.com' });
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .set('Cookie', `${CART_COOKIE}=${'a'.repeat(43)}`)
      .send({ email: 'ann@example.com', password: TEST_PASSWORD });
    expect(res.status).toBe(200);
  });
});
