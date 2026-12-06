import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { setPaymentGateway } from '../src/lib/razorpay';
import { reconcilePendingRefunds } from '../src/services/refund.service';
import { istDayOf } from '../src/utils/dates';
import { FakeGateway } from './fake-gateway';
import { closeDatabase, createCatalogGroups, createCategory, createUser, resetDatabase, signInAs, type Api } from './helpers';
import { placePaidOrder } from './shop-helpers';

let app: ReturnType<typeof createApp>;
let gateway: FakeGateway;
let api: Api;

beforeEach(async () => {
  app = createApp();
  gateway = new FakeGateway();
  setPaymentGateway(gateway);
  await resetDatabase();
  await createCatalogGroups();
  await prisma.storeSetting.create({ data: { key: 'shipping', value: { flat_fee: 40, free_above: 499, currency: 'INR' } } });
  await createUser({ email: 'admin@example.com', role: 'ADMIN' });
  api = await signInAs(app, 'admin@example.com');
});

afterAll(async () => {
  setPaymentGateway(undefined);
  await closeDatabase();
});

const paid = (opts: Parameters<typeof placePaidOrder>[2] = {}) => placePaidOrder(app, gateway, opts);
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);
const setPaidAt = (orderId: string, at: Date) => prisma.order.update({ where: { id: orderId }, data: { paidAt: at, createdAt: at } });
const cancel = (orderId: string) => api.post(`/api/admin/orders/${orderId}/cancel`).send({ reason: 'Customer asked' });

describe('dashboard', () => {
  it('is empty but complete for a shop with no orders', async () => {
    const res = await api.get('/api/admin/dashboard');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toMatchObject({
      today: { orders: 0, revenue: '0.00', refunds: '0.00' },
      month: { orders: 0, revenue: '0.00', refunds: '0.00' },
      needsAction: { toConfirm: 0, toPack: 0, toShip: 0, refundsPending: 0 },
      lowStock: { out: 0, low: 0, items: [] },
      recentOrders: [],
    });
    expect(res.body.chart).toHaveLength(30);
    expect(res.body.chart.at(-1).day).toBe(istDayOf(new Date()));
    expect(res.body.chart.every((d: { revenue: string; orders: number }) => d.revenue === '0.00' && d.orders === 0)).toBe(true);
  });

  it('adds up the day, the month and what needs doing', async () => {
    const waiting = await paid({ name: 'Waiting' });
    const confirmed = await paid({ name: 'Confirmed' });
    const packed = await paid({ name: 'Packed' });
    const cancelled = await paid({ name: 'Cancelled', price: 600 });
    await api.post(`/api/admin/orders/${confirmed.orderId}/advance`).send({ to: 'CONFIRMED' });
    await api.post(`/api/admin/orders/${packed.orderId}/advance`).send({ to: 'CONFIRMED' });
    await api.post(`/api/admin/orders/${packed.orderId}/advance`).send({ to: 'PACKED' });
    gateway.refundStatus = 'pending';
    expect((await cancel(cancelled.orderId)).status).toBe(200);

    const res = await api.get('/api/admin/dashboard');
    // 340 + 340 + 340 + 600 paid today; the cancelled 600 is still waiting for Razorpay, so nothing is refunded yet.
    expect(res.body.today).toEqual({ orders: 4, revenue: '1620.00', refunds: '0.00' });
    expect(res.body.needsAction).toEqual({ toConfirm: 1, toPack: 1, toShip: 1, refundsPending: 1 });
    expect(res.body.chart.at(-1)).toEqual({ day: istDayOf(new Date()), revenue: '1620.00', orders: 4 });

    gateway.refundStates.set(gateway.refunds[0]!.id, 'processed');
    await reconcilePendingRefunds();
    const after = await api.get('/api/admin/dashboard');
    expect(after.body.today).toEqual({ orders: 4, revenue: '1020.00', refunds: '600.00' });
    expect(after.body.needsAction.refundsPending).toBe(0);
    expect(after.body.recentOrders).toHaveLength(4);
    expect(after.body.recentOrders.map((o: { id: string }) => o.id)).toContain(waiting.orderId);
  });

  it('lists the most recently paid orders first, five at most', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      const order = await paid({ name: `Item ${i}` });
      await prisma.order.update({ where: { id: order.orderId }, data: { paidAt: new Date(Date.now() - (6 - i) * 60_000) } });
      ids.push(order.orderId);
    }
    const res = await api.get('/api/admin/dashboard');
    expect(res.body.recentOrders.map((o: { id: string }) => o.id)).toEqual(ids.slice(1).reverse());
    expect(res.body.recentOrders[0]).toMatchObject({ status: 'PAID', paymentStatus: 'PAID', total: '340.00', email: 'buyer@example.com' });
  });

  it('puts old orders in the chart on their own day and out of today and this month', async () => {
    const old = await paid({ name: 'Old' });
    await setPaidAt(old.orderId, daysAgo(45));
    const recent = await paid({ name: 'Recent' });
    await setPaidAt(recent.orderId, daysAgo(3));

    const res = await api.get('/api/admin/dashboard');
    expect(res.body.today.orders).toBe(0);
    const day = res.body.chart.find((d: { day: string }) => d.day === istDayOf(daysAgo(3)));
    expect(day).toEqual({ day: istDayOf(daysAgo(3)), revenue: '340.00', orders: 1 });
    const total = res.body.chart.reduce((sum: number, d: { revenue: string }) => sum + Number(d.revenue), 0);
    expect(total).toBe(340);
  });

  it('counts a refund on the day Razorpay finished it, which can make a day negative', async () => {
    const order = await paid();
    await setPaidAt(order.orderId, daysAgo(3));
    expect((await cancel(order.orderId)).status).toBe(200);

    const res = await api.get('/api/admin/dashboard');
    expect(res.body.today).toMatchObject({ orders: 0, revenue: '-340.00', refunds: '340.00' });
    expect(res.body.chart.find((d: { day: string }) => d.day === istDayOf(daysAgo(3))).revenue).toBe('340.00');
    expect(res.body.chart.at(-1).revenue).toBe('-340.00');
  });

  it('warns about low and sold-out items', async () => {
    await paid({ name: 'Almost gone', stock: 3 });
    await paid({ name: 'Gone', stock: 1 });
    await paid({ name: 'Plenty', stock: 50 });

    const res = await api.get('/api/admin/dashboard');
    expect(res.body.lowStock).toMatchObject({ out: 1, low: 1 });
    expect(res.body.lowStock.items.map((i: { product: { name: string } }) => i.product.name)).toEqual(['Gone', 'Almost gone']);
  });
});

describe('sales overview', () => {
  async function sampleSales() {
    await createCategory('lamps', 'Lamps', 'type');
    await createCategory('frames', 'Frames', 'type');
    await createCategory('birthday', 'Birthday', 'occasion');
    const lampA = await paid({ name: 'Lamp A', price: 300, categories: ['lamps', 'birthday'], method: 'upi' });
    const frameB = await paid({ name: 'Frame B', price: 300, qty: 2, categories: ['frames'], method: 'card' });
    const lampC = await paid({ name: 'Lamp C', price: 500, categories: ['lamps'], method: 'upi' });
    return { lampA, frameB, lampC };
  }

  it('is empty but complete when nothing has sold', async () => {
    const res = await api.get('/api/admin/sales');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      range: { from: `${istDayOf(new Date()).slice(0, 7)}-01`, to: istDayOf(new Date()) },
      totals: { orders: 0, grossRevenue: '0.00', refunds: '0.00', netRevenue: '0.00', averageOrderValue: '0.00' },
      byType: [],
      topProducts: [],
      ordersByStatus: [],
      paymentMethods: [],
    });
  });

  it('reports revenue, types, best sellers, statuses and payment methods', async () => {
    await sampleSales();
    const res = await api.get('/api/admin/sales');

    // 300 + 40 shipping, 600 (free shipping), 500 (free shipping).
    expect(res.body.totals).toEqual({ orders: 3, grossRevenue: '1440.00', refunds: '0.00', netRevenue: '1440.00', averageOrderValue: '480.00' });
    // Item sales only: shipping is not a product sale. The occasion category is not a type.
    expect(res.body.byType).toEqual([
      { name: 'Lamps', units: 2, sales: '800.00' },
      { name: 'Frames', units: 2, sales: '600.00' },
    ]);
    expect(res.body.topProducts.map((p: { name: string; units: number; sales: string }) => [p.name, p.units, p.sales])).toEqual([
      ['Frame B', 2, '600.00'],
      ['Lamp C', 1, '500.00'],
      ['Lamp A', 1, '300.00'],
    ]);
    expect(res.body.paymentMethods).toEqual([
      { method: 'upi', payments: 2, amount: '840.00' },
      { method: 'card', payments: 1, amount: '600.00' },
    ]);
    expect(res.body.ordersByStatus).toEqual([{ status: 'PAID', count: 3 }]);
  });

  it('subtracts refunds and leaves refunded orders out of the item tables', async () => {
    const { lampC } = await sampleSales();
    expect((await cancel(lampC.orderId)).status).toBe(200);

    const res = await api.get('/api/admin/sales');
    expect(res.body.totals).toMatchObject({ orders: 3, grossRevenue: '1440.00', refunds: '500.00', netRevenue: '940.00' });
    expect(res.body.byType).toEqual([
      { name: 'Frames', units: 2, sales: '600.00' },
      { name: 'Lamps', units: 1, sales: '300.00' },
    ]);
    expect(res.body.topProducts.map((p: { name: string }) => p.name)).toEqual(['Frame B', 'Lamp A']);
    expect(res.body.ordersByStatus).toEqual([
      { status: 'PAID', count: 2 },
      { status: 'REFUNDED', count: 1 },
    ]);
  });

  it('cuts days at midnight in India', async () => {
    const before = await paid({ name: 'Before' });
    const after = await paid({ name: 'After' });
    // 18:29:59 UTC is 23:59:59 on 31 March in India; one second later it is 1 April.
    await setPaidAt(before.orderId, new Date('2026-03-31T18:29:59Z'));
    await setPaidAt(after.orderId, new Date('2026-03-31T18:30:00Z'));

    const april = await api.get('/api/admin/sales?from=2026-04-01&to=2026-04-01');
    expect(april.body.range).toEqual({ from: '2026-04-01', to: '2026-04-01' });
    expect(april.body.totals.orders).toBe(1);
    expect(april.body.topProducts.map((p: { name: string }) => p.name)).toEqual(['After']);

    const march = await api.get('/api/admin/sales?from=2026-03-31&to=2026-03-31');
    expect(march.body.topProducts.map((p: { name: string }) => p.name)).toEqual(['Before']);

    const both = await api.get('/api/admin/sales?from=2026-03-01&to=2026-04-30');
    expect(both.body.totals.orders).toBe(2);
  });

  it('starts the month of the end date when only an end date is given', async () => {
    const res = await api.get('/api/admin/sales?to=2026-04-15');
    expect(res.body.range).toEqual({ from: '2026-04-01', to: '2026-04-15' });
  });

  it('rejects impossible or backwards dates', async () => {
    for (const query of ['from=2026-02-30', 'from=yesterday', 'to=2026-13-01', 'from=2026-05-02&to=2026-05-01']) {
      expect((await api.get(`/api/admin/sales?${query}`)).status).toBe(400);
    }
  });
});
