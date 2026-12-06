import { rm } from 'node:fs/promises';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { privateRoot } from '../src/lib/storage/private';
import { closeDatabase, createCatalogGroups, createUser, resetDatabase } from './helpers';
import { product, UNKNOWN_ID, upload, visitor, type Visitor } from './shop-helpers';

let app: ReturnType<typeof createApp>;

interface Body {
  contact: { email: string; phone: string };
  address: Record<string, string>;
  note?: string;
  saveAddress?: boolean;
}

const body = (): Body => ({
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

const place = (who: Visitor, extra: Partial<Body> = {}) => who.post('/api/checkout').send({ ...body(), ...extra });
const add = (who: Visitor, variantId: string, quantity = 1, designAssetIds?: string[]) =>
  who.post('/api/cart/items').send({ variantId, quantity, designAssetIds });

async function signedIn(email = 'ann@example.com') {
  const user = await createUser({ email });
  const who = visitor(app);
  await who.login(email);
  return { user, who };
}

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

describe('placing an order', () => {
  it('turns the cart into an unpaid order with server-side totals and snapshots', async () => {
    const lamp = await product({ name: 'Lamp A', variants: [{ price: 300 }], gst: '18' });
    await prisma.product.update({ where: { id: lamp.id }, data: { hsnCode: '9405' } });
    const frame = await product({ name: 'Frame B', variants: [{ price: 100, color: 'Red', size: 'M' }], gst: '0', images: 1 });
    const guest = visitor(app);
    await add(guest, lamp.variantId, 1);
    await add(guest, frame.variantId, 1);

    const res = await place(guest, { note: '  Please pack carefully  ' });
    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');

    const { order, trackingToken } = res.body;
    expect(order).toMatchObject({
      status: 'PENDING_PAYMENT',
      paymentStatus: 'PENDING',
      contact: { email: 'buyer@example.com', phone: '+919876543210' },
      customerNote: 'Please pack carefully',
      shippingAddress: { recipientName: 'Asha Raman', phone: '+919123456780', line1: '12/15 Mannappan Lane', line2: null, landmark: null, city: 'Chennai', state: 'Tamil Nadu', postalCode: '600021', country: 'IN' },
      summary: { subtotal: '400.00', shipping: '40.00', taxIncluded: '45.76', total: '440.00', currency: 'INR' },
    });
    expect(order.number).toBe(`GC-${order.orderNumber}`);
    expect(order.items.map((i: { productName: string }) => i.productName)).toEqual(['Lamp A', 'Frame B']);
    expect(order.items[1]).toMatchObject({ color: 'Red', size: 'M', unitPrice: '100.00', quantity: 1, lineTotal: '100.00' });
    expect(order.items[1].imageUrl).toMatch(/^http:\/\/api\.test\/media\//);
    const holdMs = new Date(order.expiresAt).getTime() - new Date(order.createdAt).getTime();
    expect(Math.abs(holdMs - 30 * 60_000)).toBeLessThan(10_000);

    const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: { items: true, statusHistory: true } });
    expect(stored.userId).toBeNull();
    expect(stored.totalAmount.toFixed(2)).toBe('440.00');
    expect(stored.accessTokenHash).toHaveLength(64);
    expect(stored.accessTokenHash).not.toBe(trackingToken);
    expect(trackingToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const lampLine = stored.items.find((i) => i.productName === 'Lamp A')!;
    expect(lampLine).toMatchObject({ hsnCode: '9405' });
    expect(lampLine.sku).toMatch(/^SKU-/);
    expect(lampLine.gstRate?.toFixed(2)).toBe('18.00');
    expect(lampLine.taxAmount.toFixed(2)).toBe('45.76');
    expect(stored.statusHistory).toMatchObject([{ fromStatus: null, toStatus: 'PENDING_PAYMENT', changedById: null }]);

    // The cart was consumed by the order.
    expect((await guest.get('/api/cart')).body.cart.items).toEqual([]);
  });

  it('numbers orders one after another', async () => {
    const p = await product({ variants: [{ track: false }] });
    const guest = visitor(app);
    await add(guest, p.variantId);
    const first = (await place(guest)).body.order;
    await add(guest, p.variantId);
    const second = (await place(guest)).body.order;
    expect(second.orderNumber).toBe(first.orderNumber + 1);
  });

  it('is free to ship at exactly the threshold', async () => {
    const p = await product({ variants: [{ price: 499 }] });
    const guest = visitor(app);
    await add(guest, p.variantId);
    expect((await place(guest)).body.order.summary).toMatchObject({ subtotal: '499.00', shipping: '0.00', total: '499.00' });
  });

  it('reserves stock for tracked items only and writes the ledger', async () => {
    const tracked = await product({ name: 'Tracked', variants: [{ stock: 10 }] });
    const madeToOrder = await product({ name: 'Made', variants: [{ track: false, stock: 0 }] });
    const guest = visitor(app);
    await add(guest, tracked.variantId, 3);
    await add(guest, madeToOrder.variantId, 2);

    const orderId = (await place(guest)).body.order.id;

    expect((await prisma.productVariant.findUniqueOrThrow({ where: { id: tracked.variantId } })).stockQuantity).toBe(7);
    expect((await prisma.productVariant.findUniqueOrThrow({ where: { id: madeToOrder.variantId } })).stockQuantity).toBe(0);
    const ledger = await prisma.inventoryTransaction.findMany({ orderBy: { createdAt: 'asc' } });
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ variantId: tracked.variantId, quantityChange: -3, stockAfter: 7, reason: 'RESERVED', orderId });
  });

  it('can take the last items in stock', async () => {
    const p = await product({ variants: [{ stock: 2 }] });
    const guest = visitor(app);
    await add(guest, p.variantId, 2);
    expect((await place(guest)).status).toBe(201);
    expect((await prisma.productVariant.findUniqueOrThrow({ where: { id: p.variantId } })).stockQuantity).toBe(0);
  });

  it('counts two lines of the same variant together and then changes nothing', async () => {
    const p = await product({ name: 'Photo Lamp', personalised: true, variants: [{ stock: 10 }] });
    const guest = visitor(app);
    const one = (await upload(guest)).body.photo.id;
    const two = (await upload(guest)).body.photo.id;
    expect((await add(guest, p.variantId, 6, [one])).status).toBe(201);
    expect((await add(guest, p.variantId, 6, [two])).status).toBe(201);

    const res = await place(guest);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'INSUFFICIENT_STOCK', details: { variantId: p.variantId, available: 10 } });

    expect((await prisma.productVariant.findUniqueOrThrow({ where: { id: p.variantId } })).stockQuantity).toBe(10);
    expect(await prisma.order.count()).toBe(0);
    expect(await prisma.inventoryTransaction.count()).toBe(0);
    expect((await guest.get('/api/cart')).body.cart.items).toHaveLength(2);
  });

  it('moves personalisation photos to the order and keeps them private', async () => {
    const p = await product({ name: 'Photo Lamp', personalised: true });
    const guest = visitor(app);
    const photo = (await upload(guest)).body.photo.id;
    await add(guest, p.variantId, 1, [photo]);

    const res = await place(guest);
    expect(res.status).toBe(201);
    expect(res.body.order.items[0].photos).toHaveLength(1);

    const asset = await prisma.designAsset.findUniqueOrThrow({ where: { id: photo } });
    expect(asset.orderItemId).toBe(res.body.order.items[0].id);
    expect(asset.cartItemId).toBeNull();

    const route = new URL(res.body.order.items[0].photos[0].previewUrl).pathname;
    expect((await guest.get(route)).status).toBe(200);
    expect((await visitor(app).get(route)).status).toBe(404);
  });

  it('only lets one of two simultaneous submissions through', async () => {
    const p = await product({ variants: [{ stock: 10 }] });
    const guest = visitor(app);
    await add(guest, p.variantId, 2);

    const results = await Promise.all([place(guest), place(guest)]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
    expect(results.find((r) => r.status === 400)!.body.error.code).toBe('CART_EMPTY');
    expect(await prisma.order.count()).toBe(1);
    expect((await prisma.productVariant.findUniqueOrThrow({ where: { id: p.variantId } })).stockQuantity).toBe(8);
  });

  it('does not let simultaneous orders from different carts oversell', async () => {
    const p = await product({ variants: [{ stock: 3 }] });
    const buyers = [visitor(app), visitor(app), visitor(app)];
    // Each cart is legal on its own (2 of 3), but together they want 6.
    for (const buyer of buyers) await add(buyer, p.variantId, 2).then((r) => expect(r.status).toBe(201));

    const results = await Promise.all(buyers.map((b) => place(b)));

    const placed = results.filter((r) => r.status === 201);
    expect(placed).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(2);
    expect((await prisma.productVariant.findUniqueOrThrow({ where: { id: p.variantId } })).stockQuantity).toBe(1);
    expect(await prisma.order.count()).toBe(1);
  });
});

describe('orders that cannot be placed', () => {
  it('refuses an empty cart', async () => {
    const fresh = await place(visitor(app));
    expect(fresh.status).toBe(400);
    expect(fresh.body.error.code).toBe('CART_EMPTY');

    const p = await product();
    const guest = visitor(app);
    await add(guest, p.variantId);
    await place(guest);
    expect((await place(guest)).body.error.code).toBe('CART_EMPTY');
    expect(await prisma.order.count()).toBe(1);
  });

  it('names the cart lines that need attention and changes nothing', async () => {
    const gone = await product({ name: 'Gone' });
    const low = await product({ name: 'Low', variants: [{ stock: 5 }] });
    const fine = await product({ name: 'Fine' });
    const guest = visitor(app);
    const goneLine = (await add(guest, gone.variantId)).body.cart.items[0].id;
    await add(guest, low.variantId, 4);
    await add(guest, fine.variantId);
    await prisma.product.update({ where: { id: gone.id }, data: { status: 'ARCHIVED' } });
    await prisma.productVariant.update({ where: { id: low.variantId }, data: { stockQuantity: 2 } });

    const res = await place(guest);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CART_HAS_ISSUES');
    expect(res.body.error.details).toEqual(
      expect.arrayContaining([
        { itemId: goneLine, productName: 'Gone', reason: 'UNAVAILABLE' },
        expect.objectContaining({ productName: 'Low', reason: 'NOT_ENOUGH_STOCK', stockLeft: 2 }),
      ]),
    );
    expect(res.body.error.details).toHaveLength(2);
    expect(await prisma.order.count()).toBe(0);
    expect((await prisma.productVariant.findUniqueOrThrow({ where: { id: fine.variantId } })).stockQuantity).toBe(10);
    expect((await guest.get('/api/cart')).body.cart.items).toHaveLength(3);
  });

  it('never accepts prices, totals, a country or other unknown fields', async () => {
    const p = await product();
    const guest = visitor(app);
    await add(guest, p.variantId);

    expect((await guest.post('/api/checkout').send({ ...body(), total: '1.00' })).status).toBe(400);
    expect((await guest.post('/api/checkout').send({ ...body(), address: { ...body().address, country: 'US' } })).status).toBe(400);
    expect(await prisma.order.count()).toBe(0);
  });

  const mutations: [string, (b: Body) => void, string][] = [
    ['a bad email', (b) => (b.contact.email = 'not-an-email'), 'contact.email'],
    ['a bad contact phone', (b) => (b.contact.phone = '12345'), 'contact.phone'],
    ['a blank recipient', (b) => (b.address.recipientName = '   '), 'address.recipientName'],
    ['a bad recipient phone', (b) => (b.address.phone = '555'), 'address.phone'],
    ['a missing street', (b) => (b.address.line1 = ''), 'address.line1'],
    ['a missing city', (b) => delete b.address.city, 'address.city'],
    ['an unknown state', (b) => (b.address.state = 'Atlantis'), 'address.state'],
    ['a PIN starting with zero', (b) => (b.address.postalCode = '012345'), 'address.postalCode'],
    ['a short PIN', (b) => (b.address.postalCode = '60002'), 'address.postalCode'],
    ['a note that is too long', (b) => (b.note = 'x'.repeat(501)), 'note'],
  ];

  it.each(mutations)('rejects %s without touching the cart', async (_label, change, field) => {
    const p = await product();
    const guest = visitor(app);
    await add(guest, p.variantId);
    const data = body();
    change(data);

    const res = await guest.post('/api/checkout').send(data);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d: { field: string }) => d.field)).toContain(field);
    expect(await prisma.order.count()).toBe(0);
    expect((await guest.get('/api/cart')).body.cart.items).toHaveLength(1);
  });

  it('refuses writes from an untrusted origin', async () => {
    const res = await visitor(app).post('/api/checkout').set('Origin', 'https://evil.example').send(body());
    expect(res.status).toBe(403);
  });

  it('limits how many orders one visitor can place per hour', async () => {
    const guest = visitor(app);
    for (let i = 0; i < 20; i += 1) expect((await place(guest)).status).toBe(400);
    const res = await place(guest);
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });
});

describe('signed-in customers', () => {
  it('attach the order to the account and get no guest token', async () => {
    const { user, who } = await signedIn();
    const p = await product();
    await add(who, p.variantId);

    const res = await place(who);

    expect(res.status).toBe(201);
    expect(res.body.trackingToken).toBeNull();
    const stored = await prisma.order.findUniqueOrThrow({ where: { id: res.body.order.id } });
    expect(stored.userId).toBe(user.id);
    expect(stored.accessTokenHash).toBeNull();
    expect((await who.get('/api/cart')).body.cart.items).toEqual([]);
  });

  it('save the address only when they tick the box, and only once', async () => {
    const { user, who } = await signedIn();
    const p = await product({ variants: [{ track: false }] });

    await add(who, p.variantId);
    await place(who);
    expect(await prisma.address.count({ where: { userId: user.id } })).toBe(0);

    await add(who, p.variantId);
    await place(who, { saveAddress: true });
    await add(who, p.variantId);
    await place(who, { saveAddress: true });
    let saved = await prisma.address.findMany({ where: { userId: user.id } });
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ recipientName: 'Asha Raman', phone: '+919123456780', line1: '12/15 Mannappan Lane', city: 'Chennai', state: 'Tamil Nadu', postalCode: '600021', country: 'IN', isDefault: true });

    await add(who, p.variantId);
    await place(who, { saveAddress: true, address: { ...body().address, line1: '5 Beach Road', postalCode: '600001' } });
    saved = await prisma.address.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'asc' } });
    expect(saved.map((a) => a.isDefault)).toEqual([true, false]);
  });

  it('can still order when the address book is full', async () => {
    const { user, who } = await signedIn();
    await prisma.address.createMany({
      data: Array.from({ length: 10 }, (_, i) => ({ userId: user.id, recipientName: 'Old', phone: '+919123456780', line1: `${i} Old Street`, city: 'Chennai', state: 'Tamil Nadu', postalCode: '600021' })),
    });
    const p = await product();
    await add(who, p.variantId);

    expect((await place(who, { saveAddress: true })).status).toBe(201);
    expect(await prisma.address.count({ where: { userId: user.id } })).toBe(10);
  });

  it('are not blocked when a guest ticks save address', async () => {
    const p = await product();
    const guest = visitor(app);
    await add(guest, p.variantId);
    expect((await place(guest, { saveAddress: true })).status).toBe(201);
    expect(await prisma.address.count()).toBe(0);
  });
});

describe('viewing an order', () => {
  async function guestOrder() {
    const p = await product({ name: 'Lamp' });
    const guest = visitor(app);
    await add(guest, p.variantId);
    const { order, trackingToken } = (await place(guest)).body;
    return { order, trackingToken: trackingToken as string };
  }

  it('lets a guest open it with the secret token in a header', async () => {
    const { order, trackingToken } = await guestOrder();
    const res = await visitor(app).get(`/api/orders/${order.id}`).set('X-Order-Token', trackingToken);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.order).toEqual(order);
  });

  it('hides it from everyone without the token', async () => {
    const { order, trackingToken } = await guestOrder();
    const stranger = visitor(app);

    expect((await stranger.get(`/api/orders/${order.id}`)).status).toBe(404);
    expect((await stranger.get(`/api/orders/${order.id}`).set('X-Order-Token', 'a'.repeat(43))).status).toBe(404);
    expect((await stranger.get(`/api/orders/${order.id}`).set('X-Order-Token', 'short')).status).toBe(404);
    // A token in the URL is ignored on purpose.
    expect((await stranger.get(`/api/orders/${order.id}?token=${trackingToken}`)).status).toBe(404);

    const { who } = await signedIn('other@example.com');
    expect((await who.get(`/api/orders/${order.id}`)).status).toBe(404);
  });

  it('lets the signed-in owner open it from any device', async () => {
    const { who } = await signedIn();
    const p = await product();
    await add(who, p.variantId);
    const orderId = (await place(who)).body.order.id;

    const laptop = visitor(app);
    await laptop.login('ann@example.com');
    const res = await laptop.get(`/api/orders/${orderId}`);
    expect(res.status).toBe(200);
    expect(res.body.order.id).toBe(orderId);

    const { who: other } = await signedIn('other@example.com');
    expect((await other.get(`/api/orders/${orderId}`)).status).toBe(404);
  });

  it('answers 404 for an unknown order and 400 for a malformed id', async () => {
    const guest = visitor(app);
    expect((await guest.get(`/api/orders/${UNKNOWN_ID}`)).status).toBe(404);
    expect((await guest.get('/api/orders/not-an-id')).status).toBe(400);
  });
});
