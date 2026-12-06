import { existsSync } from 'node:fs';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import type { OrderStatus } from '../src/generated/prisma/client';
import { setMailer } from '../src/lib/mail';
import { prisma } from '../src/lib/prisma';
import { setPaymentGateway } from '../src/lib/razorpay';
import { privatePhotoPath } from '../src/lib/storage/private';
import { FakeGateway } from './fake-gateway';
import { FakeMailer } from './fake-mailer';
import { closeDatabase, createCatalogGroups, createOrderFor, createUser, resetDatabase, signInAs, TEST_PASSWORD, type Api } from './helpers';
import { ORIGIN, placePaidOrder, product, UNKNOWN_ID, upload, visitor } from './shop-helpers';

let app: ReturnType<typeof createApp>;
let gateway: FakeGateway;
let api: Api;
let userId: string;

beforeEach(async () => {
  app = createApp();
  gateway = new FakeGateway();
  setPaymentGateway(gateway);
  setMailer(new FakeMailer());
  await resetDatabase();
  await createCatalogGroups();
  userId = (await createUser({ email: 'asha@example.com' })).id;
  api = await signInAs(app, 'asha@example.com');
});

afterAll(async () => {
  setPaymentGateway(undefined);
  setMailer(undefined);
  await closeDatabase();
});

const address = (over: Record<string, unknown> = {}) => ({
  recipientName: 'Asha Raman',
  phone: '91234 56780',
  line1: '12/15 Mannappan Lane',
  city: 'Chennai',
  state: 'Tamil Nadu',
  postalCode: '600021',
  ...over,
});

describe('profile', () => {
  const body = { firstName: 'Asha', lastName: 'Raman', phone: '98765 43210' };

  it('needs a signed-in customer', async () => {
    expect((await request(app).put('/api/account/profile').set('Origin', ORIGIN).send(body)).status).toBe(401);
  });

  it('saves the name and a normalised phone number, and can clear the optional parts', async () => {
    const saved = await api.put('/api/account/profile').send(body);
    expect(saved.status).toBe(200);
    expect(saved.headers['cache-control']).toBe('no-store');
    expect(saved.body.user).toMatchObject({ firstName: 'Asha', lastName: 'Raman', phone: '+919876543210', email: 'asha@example.com' });
    expect(JSON.stringify(saved.body)).not.toMatch(/password|hash/i);

    const cleared = await api.put('/api/account/profile').send({ firstName: ' Asha ', lastName: '', phone: '' });
    expect(cleared.body.user).toMatchObject({ firstName: 'Asha', lastName: null, phone: null });
  });

  it('refuses bad input and any attempt to change the email or role', async () => {
    expect((await api.put('/api/account/profile').send({ ...body, firstName: '  ' })).status).toBe(400);
    expect((await api.put('/api/account/profile').send({ ...body, phone: '12345' })).status).toBe(400);
    expect((await api.put('/api/account/profile').send({ ...body, email: 'other@example.com' })).status).toBe(400);
    expect((await api.put('/api/account/profile').send({ ...body, role: 'ADMIN' })).status).toBe(400);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).role).toBe('CUSTOMER');
  });
});

describe('address book', () => {
  const add = (over: Record<string, unknown> = {}) => api.post('/api/account/addresses').send(address(over));

  it('needs a signed-in customer', async () => {
    expect((await request(app).get('/api/account/addresses')).status).toBe(401);
  });

  it('makes the first address the default and keeps others as they are', async () => {
    const first = await add();
    expect(first.status).toBe(201);
    expect(first.body.address).toMatchObject({ label: 'HOME', recipientName: 'Asha Raman', phone: '+919123456780', line2: null, landmark: null, isDefault: true });

    const second = await add({ label: 'WORK', line1: '4 Anna Salai', line2: '', landmark: 'Opposite the bank' });
    expect(second.body.address).toMatchObject({ label: 'WORK', line2: null, landmark: 'Opposite the bank', isDefault: false });

    const list = await api.get('/api/account/addresses');
    expect(list.body.addresses.map((a: { id: string }) => a.id)).toEqual([first.body.address.id, second.body.address.id]);
  });

  it('moves the default when a new address asks for it, and never leaves two', async () => {
    const first = await add();
    const second = await add({ isDefault: true });
    expect(second.body.address.isDefault).toBe(true);

    const list = (await api.get('/api/account/addresses')).body.addresses as { id: string; isDefault: boolean }[];
    expect(list.filter((a) => a.isDefault).map((a) => a.id)).toEqual([second.body.address.id]);

    const back = await api.post(`/api/account/addresses/${first.body.address.id}/default`);
    expect(back.status).toBe(200);
    expect(await prisma.address.count({ where: { userId, isDefault: true } })).toBe(1);
    expect((await prisma.address.findUniqueOrThrow({ where: { id: first.body.address.id } })).isDefault).toBe(true);
  });

  it('edits an address in full', async () => {
    const { body } = await add();
    const edited = await api.put(`/api/account/addresses/${body.address.id}`).send(address({ label: 'OTHER', city: 'Madurai', line2: 'Second floor', postalCode: '625001' }));
    expect(edited.status).toBe(200);
    expect(edited.body.address).toMatchObject({ id: body.address.id, label: 'OTHER', city: 'Madurai', line2: 'Second floor', postalCode: '625001', isDefault: true });
  });

  it('promotes the newest remaining address when the default is deleted', async () => {
    const first = await add();
    const second = await add({ line1: 'Second' });
    const third = await add({ line1: 'Third' });

    expect((await api.delete(`/api/account/addresses/${first.body.address.id}`)).status).toBe(204);
    const list = (await api.get('/api/account/addresses')).body.addresses as { id: string; isDefault: boolean }[];
    expect(list.map((a) => a.id)).toEqual([third.body.address.id, second.body.address.id]);
    expect(list[0]!.isDefault).toBe(true);

    for (const a of list) await api.delete(`/api/account/addresses/${a.id}`);
    expect((await api.get('/api/account/addresses')).body.addresses).toEqual([]);
  });

  it('keeps at most ten', async () => {
    for (let i = 0; i < 10; i += 1) expect((await add({ line1: `Street ${i}` })).status).toBe(201);
    const eleventh = await add({ line1: 'One too many' });
    expect(eleventh.status).toBe(409);
    expect(eleventh.body.error.code).toBe('ADDRESS_LIMIT');
  });

  it('never touches another customer\'s addresses', async () => {
    const other = await createUser({ email: 'meera@example.com' });
    const theirs = await prisma.address.create({ data: { userId: other.id, recipientName: 'Meera', phone: '+919000011122', line1: 'Theirs', city: 'Kochi', state: 'Kerala', postalCode: '682001', isDefault: true } });

    expect((await api.get('/api/account/addresses')).body.addresses).toEqual([]);
    expect((await api.put(`/api/account/addresses/${theirs.id}`).send(address({ label: 'HOME' }))).status).toBe(404);
    expect((await api.post(`/api/account/addresses/${theirs.id}/default`)).status).toBe(404);
    expect((await api.delete(`/api/account/addresses/${theirs.id}`)).status).toBe(404);
    expect((await api.delete(`/api/account/addresses/${UNKNOWN_ID}`)).status).toBe(404);
    expect((await api.delete('/api/account/addresses/not-an-id')).status).toBe(400);
    expect((await prisma.address.findUniqueOrThrow({ where: { id: theirs.id } })).line1).toBe('Theirs');
  });

  it('validates the address', async () => {
    for (const over of [{ state: 'Atlantis' }, { postalCode: '012345' }, { postalCode: '60002' }, { phone: '123' }, { line1: '' }, { city: ' ' }, { label: 'VACATION' }, { country: 'US' }, { userId }]) {
      expect((await add(over)).status).toBe(400);
    }
    expect(await prisma.address.count()).toBe(0);
  });
});

describe('my orders', () => {
  async function orderFor(forUser: string, opts: { status?: OrderStatus; paid?: boolean; at?: Date } = {}) {
    const p = await product();
    const base = await createOrderFor(p.id, p.variantId, { userId: forUser, paid: opts.paid });
    return prisma.order.update({
      where: { id: base.id },
      data: { status: opts.status ?? 'PENDING_PAYMENT', paidAt: opts.paid ? new Date() : null, ...(opts.at && { createdAt: opts.at }) },
    });
  }

  it('needs a signed-in customer', async () => {
    expect((await request(app).get('/api/account/orders')).status).toBe(401);
  });

  it('lists paid and waiting orders, newest first, and hides the ones that never took money', async () => {
    const stranger = await createUser({ email: 'meera@example.com' });
    const old = await orderFor(userId, { status: 'DELIVERED', paid: true, at: new Date(Date.now() - 5 * 86_400_000) });
    const fresh = await orderFor(userId, { status: 'PAID', paid: true });
    const waiting = await orderFor(userId, { status: 'PENDING_PAYMENT', at: new Date(Date.now() + 1000) });
    await orderFor(userId, { status: 'CANCELLED' });
    await orderFor(stranger.id, { status: 'PAID', paid: true });

    const res = await api.get('/api/account/orders');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.items.map((o: { id: string }) => o.id)).toEqual([waiting.id, fresh.id, old.id]);
    expect(res.body).toMatchObject({ page: 1, total: 3, totalPages: 1 });
    expect(res.body.items[1]).toMatchObject({ number: `GC-${fresh.orderNumber}`, status: 'PAID', paymentStatus: 'PAID', total: '100.00', itemCount: 1 });
    expect(res.body.items[1].items).toEqual([expect.objectContaining({ name: 'Lamp', quantity: 1 })]);
  });

  it('paginates', async () => {
    for (let i = 0; i < 3; i += 1) await orderFor(userId, { status: 'PAID', paid: true, at: new Date(Date.now() - i * 1000) });
    const page = await api.get('/api/account/orders?pageSize=2&page=2');
    expect(page.body).toMatchObject({ page: 2, pageSize: 2, total: 3, totalPages: 2 });
    expect(page.body.items).toHaveLength(1);
    expect((await api.get('/api/account/orders?page=0')).status).toBe(400);
  });
});

describe('what a customer sees of an order', () => {
  it('shows the life of the order, the courier and the refunds, but nothing meant for the admin', async () => {
    const placed = await placePaidOrder(app, gateway);
    const { orderId, token } = placed;
    await prisma.order.update({ where: { id: orderId }, data: { adminNote: 'secret admin note' } });
    await prisma.shipment.create({ data: { orderId, carrier: 'DTDC', trackingNumber: 'D123', trackingUrl: 'https://track.example.com/D123', shippedAt: new Date() } });
    // A part-refund line and a failed attempt are not milestones.
    await prisma.orderStatusHistory.create({ data: { orderId, fromStatus: 'PAID', toStatus: 'PAID', note: 'Refund of 10 started' } });
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId } });
    await prisma.refund.create({ data: { paymentId: payment.id, amount: '10.00', status: 'PROCESSED' } });
    await prisma.refund.create({ data: { paymentId: payment.id, amount: '5.00', status: 'PENDING' } });

    const res = await request(app).get(`/api/orders/${orderId}`).set('X-Order-Token', token);
    expect(res.status).toBe(200);
    const order = res.body.order;
    expect(order.timeline.map((t: { status: string }) => t.status)).toEqual(['PENDING_PAYMENT', 'PAID']);
    expect(order.payment).toEqual({ method: 'upi' });
    expect(order.refunds).toEqual({ processed: '10.00', pending: '5.00' });
    expect(order.shipments).toEqual([expect.objectContaining({ carrier: 'DTDC', trackingNumber: 'D123', trackingUrl: 'https://track.example.com/D123', deliveredAt: null })]);
    expect(order.paidAt).toBeTruthy();
    expect(JSON.stringify(res.body)).not.toMatch(/secret admin note|adminNote|changedBy|gatewayOrderId|gatewayPaymentId|pay_fake|order_fake|accessTokenHash/);
  });

  it('shows the same to the signed-in owner and to nobody else', async () => {
    const p = await product();
    const mine = await createOrderFor(p.id, p.variantId, { userId, paid: true });
    expect((await api.get(`/api/orders/${mine.id}`)).status).toBe(200);

    await createUser({ email: 'meera@example.com' });
    const stranger = await signInAs(app, 'meera@example.com');
    expect((await stranger.get(`/api/orders/${mine.id}`)).status).toBe(404);
    expect((await request(app).get(`/api/orders/${mine.id}`)).status).toBe(404);
  });
});

describe('deleting the account', () => {
  const remove = (who: Pick<Api, 'post'>, password = TEST_PASSWORD) => who.post('/api/account/delete').send({ password });

  async function orderFor(status: OrderStatus, paid = true) {
    const p = await product();
    const base = await createOrderFor(p.id, p.variantId, { userId, paid });
    return prisma.order.update({ where: { id: base.id }, data: { status, paidAt: paid ? new Date() : null } });
  }

  it('needs the right password and changes nothing without it', async () => {
    const res = await remove(api, 'Not-my-password-1');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'WRONG_PASSWORD', details: [{ field: 'password', message: 'Your password is not correct' }] });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).isActive).toBe(true);
    expect((await api.get('/api/auth/me')).status).toBe(200);
    expect((await request(app).post('/api/account/delete').set('Origin', ORIGIN).send({ password: TEST_PASSWORD })).status).toBe(401);
  });

  it('waits until paid orders are finished', async () => {
    for (const status of ['PAID', 'CONFIRMED', 'PACKED', 'SHIPPED', 'REFUND_PENDING'] as const) {
      const order = await orderFor(status);
      const res = await remove(api);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('ORDERS_IN_PROGRESS');
      await prisma.order.delete({ where: { id: order.id } });
    }
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).isActive).toBe(true);
  });

  it('removes what is personal, keeps the orders and frees the email', async () => {
    await prisma.address.create({ data: { userId, recipientName: 'Asha', phone: '+919123456780', line1: 'Home', city: 'Chennai', state: 'Tamil Nadu', postalCode: '600021', isDefault: true } });
    const done = await orderFor('DELIVERED');
    await orderFor('PENDING_PAYMENT', false);
    const shopper = visitor(app);
    await shopper.login('asha@example.com');
    const photo = (await upload(shopper)).body.photo as { id: string };
    const file = privatePhotoPath((await prisma.designAsset.findUniqueOrThrow({ where: { id: photo.id } })).publicId)!;
    expect(existsSync(file)).toBe(true);

    const res = await remove(shopper);
    expect(res.status).toBe(204);
    expect((res.headers['set-cookie'] as unknown as string[]).join(';')).toMatch(/gc_session=;/);

    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user).toMatchObject({ email: `deleted-${userId}@deleted.invalid`, firstName: 'Deleted', lastName: null, phone: null, isActive: false, emailVerifiedAt: null });
    expect(await prisma.address.count({ where: { userId } })).toBe(0);
    expect(await prisma.authSession.count({ where: { userId } })).toBe(0);
    expect(await prisma.cart.count({ where: { userId } })).toBe(0);
    expect(await prisma.designAsset.count({ where: { id: photo.id } })).toBe(0);
    expect(existsSync(file)).toBe(false);

    // The order record stays for tax purposes, with its own copy of the delivery and contact details.
    const kept = await prisma.order.findUniqueOrThrow({ where: { id: done.id } });
    expect(kept).toMatchObject({ userId, customerEmail: 'buyer@example.com' });

    expect((await request(app).post('/api/auth/login').set('Origin', ORIGIN).send({ email: 'asha@example.com', password: TEST_PASSWORD })).status).toBe(401);
    const again = await request(app).post('/api/auth/register').set('Origin', ORIGIN).send({ firstName: 'Asha', email: 'asha@example.com', password: TEST_PASSWORD });
    expect(again.status).toBe(201);
  });

  it('is not available to the owner\'s admin account', async () => {
    await createUser({ email: 'owner@example.com', role: 'ADMIN' });
    const admin = await signInAs(app, 'owner@example.com');
    expect((await remove(admin)).status).toBe(403);
    expect((await prisma.user.findUniqueOrThrow({ where: { email: 'owner@example.com' } })).isActive).toBe(true);
  });

  it('limits password guesses', async () => {
    for (let i = 0; i < 5; i += 1) expect((await remove(api, `Wrong-pass-${i}`)).status).toBe(400);
    expect((await remove(api)).status).toBe(429);
  });
});
