import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { setPaymentGateway } from '../src/lib/razorpay';
import { reconcilePendingRefunds, retryPendingRefunds } from '../src/services/refund.service';
import { FakeGateway } from './fake-gateway';
import { closeDatabase, createCatalogGroups, createUser, resetDatabase, signInAs, type Api } from './helpers';
import { checkoutBody, placePaidOrder, product, signPayment, UNKNOWN_ID, visitor } from './shop-helpers';

let app: ReturnType<typeof createApp>;
let gateway: FakeGateway;
let api: Api;
let adminId: string;

beforeEach(async () => {
  app = createApp();
  gateway = new FakeGateway();
  setPaymentGateway(gateway);
  await resetDatabase();
  await createCatalogGroups();
  await prisma.storeSetting.create({ data: { key: 'shipping', value: { flat_fee: 40, free_above: 499, currency: 'INR' } } });
  adminId = (await createUser({ email: 'admin@example.com', role: 'ADMIN' })).id;
  api = await signInAs(app, 'admin@example.com');
});

afterAll(async () => {
  setPaymentGateway(undefined);
  await closeDatabase();
});

const paid = (opts: Parameters<typeof placePaidOrder>[2] = {}) => placePaidOrder(app, gateway, opts);

// An order that was placed but never paid.
async function placeUnpaid() {
  const p = await product({ name: 'Lamp', variants: [{ price: 300, stock: 10 }] });
  const guest = visitor(app);
  await guest.post('/api/cart/items').send({ variantId: p.variantId, quantity: 1 });
  const res = await guest.post('/api/checkout').send(checkoutBody());
  expect(res.status).toBe(201);
  return { orderId: res.body.order.id as string, variantId: p.variantId, guest, token: res.body.trackingToken as string };
}

const advance = (orderId: string, body: object) => api.post(`/api/admin/orders/${orderId}/advance`).send(body);
const ship = (orderId: string) => advance(orderId, { to: 'SHIPPED', carrier: 'DTDC', trackingNumber: 'D123456789' });

async function moveTo(orderId: string, status: 'CONFIRMED' | 'PACKED' | 'SHIPPED' | 'DELIVERED') {
  const steps = ['CONFIRMED', 'PACKED', 'SHIPPED', 'DELIVERED'];
  for (const step of steps.slice(0, steps.indexOf(status) + 1)) {
    const res = step === 'SHIPPED' ? await ship(orderId) : await advance(orderId, { to: step });
    expect(res.status).toBe(200);
  }
}

const statusOf = async (orderId: string) => {
  const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  return { status: order.status, paymentStatus: order.paymentStatus };
};
const stockOf = async (variantId: string) => (await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } })).stockQuantity;
const refundsOf = (orderId: string) => prisma.refund.findMany({ where: { payment: { orderId } }, orderBy: { createdAt: 'asc' } });

describe('access', () => {
  it('turns away visitors and customers', async () => {
    const { orderId } = await paid();
    const anonymous = await visitor(app).get('/api/admin/orders');
    expect(anonymous.status).toBe(401);

    await createUser({ email: 'customer@example.com' });
    const customer = await signInAs(app, 'customer@example.com');
    expect((await customer.get('/api/admin/orders')).status).toBe(403);
    expect((await customer.get(`/api/admin/orders/${orderId}`)).status).toBe(403);
    expect((await customer.post(`/api/admin/orders/${orderId}/cancel`).send({ reason: 'x' })).status).toBe(403);
    expect((await customer.get('/api/admin/dashboard')).status).toBe(403);
  });
});

describe('order list', () => {
  it('sorts orders into tabs and counts them', async () => {
    const toConfirm = await paid({ name: 'A' });
    const packed = await paid({ name: 'B' });
    const shipped = await paid({ name: 'C' });
    const delivered = await paid({ name: 'D' });
    const cancelled = await paid({ name: 'E' });
    await placeUnpaid();
    await moveTo(packed.orderId, 'PACKED');
    await moveTo(shipped.orderId, 'SHIPPED');
    await moveTo(delivered.orderId, 'DELIVERED');
    expect((await api.post(`/api/admin/orders/${cancelled.orderId}/cancel`).send({ reason: 'Customer asked' })).status).toBe(200);

    const tab = async (name: string) => api.get(`/api/admin/orders?tab=${name}`);
    const numbers = (res: { body: { items: { number: string }[] } }) => res.body.items.map((o) => o.number).sort();

    const action = await tab('action');
    expect(action.status).toBe(200);
    expect(action.headers['cache-control']).toBe('no-store');
    expect(numbers(action)).toEqual([toConfirm.number, packed.number].sort());
    expect(numbers(await tab('shipped'))).toEqual([shipped.number]);
    expect(numbers(await tab('delivered'))).toEqual([delivered.number]);
    expect(numbers(await tab('cancelled'))).toEqual([cancelled.number]);

    const all = await tab('all');
    expect(all.body.total).toBe(6);
    expect(all.body.counts).toEqual({ action: 2, shipped: 1, delivered: 1, cancelled: 1, all: 6 });
  });

  it('defaults to the orders that need action and hides unpaid checkouts there', async () => {
    await placeUnpaid();
    const waiting = await paid();
    const res = await api.get('/api/admin/orders');
    expect(res.body.items.map((o: { id: string }) => o.id)).toEqual([waiting.orderId]);
  });

  it('describes each order for the table without leaking secrets', async () => {
    const order = await paid({ qty: 2 });
    const res = await api.get('/api/admin/orders?tab=all');
    const row = res.body.items[0];
    expect(row).toMatchObject({
      id: order.orderId,
      number: order.number,
      status: 'PAID',
      paymentStatus: 'PAID',
      total: '600.00',
      itemCount: 2,
      customer: { name: 'Asha Raman', email: 'buyer@example.com', phone: '+919876543210', isGuest: true },
    });
    expect(row.items).toEqual([expect.objectContaining({ name: 'Lamp', quantity: 2 })]);
    expect(JSON.stringify(res.body)).not.toMatch(/accessTokenHash|access_token|gatewayPayload/);
  });

  it('searches by order number, email and phone', async () => {
    const first = await paid({ name: 'A' });
    const second = await paid({ name: 'B' });
    await prisma.order.update({ where: { id: second.orderId }, data: { customerEmail: 'other@shop.in', customerPhone: '+919000011122' } });

    const ids = async (q: string) => (await api.get(`/api/admin/orders?tab=all&q=${encodeURIComponent(q)}`)).body.items.map((o: { id: string }) => o.id);
    expect(await ids(first.number)).toEqual([first.orderId]);
    expect(await ids(first.number.replace('GC-', '#'))).toEqual([first.orderId]);
    expect(await ids(first.number.replace('GC-', ''))).toEqual([first.orderId]);
    expect(await ids('OTHER@shop')).toEqual([second.orderId]);
    expect(await ids('90000 11122')).toEqual([second.orderId]);
    expect(await ids('buyer@example')).toEqual([first.orderId]);
    expect(await ids('nobody')).toEqual([]);
  });

  it('filters by date in Indian time', async () => {
    const early = await paid({ name: 'A' });
    const late = await paid({ name: 'B' });
    // 18:29:59 UTC is 23:59:59 on 31 March in India; one second later it is already 1 April.
    await prisma.order.update({ where: { id: early.orderId }, data: { createdAt: new Date('2026-03-31T18:29:59Z') } });
    await prisma.order.update({ where: { id: late.orderId }, data: { createdAt: new Date('2026-03-31T18:30:00Z') } });

    const ids = async (query: string) => (await api.get(`/api/admin/orders?tab=all&${query}`)).body.items.map((o: { id: string }) => o.id);
    expect(await ids('from=2026-04-01&to=2026-04-01')).toEqual([late.orderId]);
    expect(await ids('from=2026-03-31&to=2026-03-31')).toEqual([early.orderId]);
    expect((await ids('from=2026-03-31&to=2026-04-01')).sort()).toEqual([early.orderId, late.orderId].sort());
  });

  it('paginates and validates the query', async () => {
    for (let i = 0; i < 3; i += 1) await paid({ name: `Item ${i}` });
    const page = await api.get('/api/admin/orders?tab=all&pageSize=2&page=2');
    expect(page.body).toMatchObject({ page: 2, pageSize: 2, total: 3, totalPages: 2 });
    expect(page.body.items).toHaveLength(1);

    expect((await api.get('/api/admin/orders?tab=nonsense')).status).toBe(400);
    expect((await api.get('/api/admin/orders?from=2026-02-30')).status).toBe(400);
    expect((await api.get('/api/admin/orders?from=2026-05-02&to=2026-05-01')).status).toBe(400);
  });
});

describe('order detail', () => {
  it('shows everything the admin needs to make and ship the order', async () => {
    const order = await paid({ qty: 2 });
    const res = await api.get(`/api/admin/orders/${order.orderId}`);

    expect(res.status).toBe(200);
    const detail = res.body.order;
    expect(detail).toMatchObject({
      id: order.orderId,
      number: order.number,
      status: 'PAID',
      paymentStatus: 'PAID',
      contact: { email: 'buyer@example.com', phone: '+919876543210' },
      shippingAddress: { recipientName: 'Asha Raman', city: 'Chennai', state: 'Tamil Nadu', postalCode: '600021' },
      summary: { subtotal: '600.00', shipping: '0.00', total: '600.00' },
      customer: null,
      adminNote: null,
      paymentNeedsReview: false,
      shipments: [],
      refunds: [],
    });
    expect(detail.items[0]).toMatchObject({ productId: order.productId, variantId: order.variantId, productName: 'Lamp', quantity: 2, lineTotal: '600.00' });
    expect(detail.payments).toEqual([
      expect.objectContaining({ gatewayOrderId: order.gatewayOrderId, gatewayPaymentId: order.gatewayPaymentId, status: 'CAPTURED', method: 'upi', amount: '600.00' }),
    ]);
    expect(detail.history.map((h: { to: string }) => h.to)).toEqual(['PENDING_PAYMENT', 'PAID']);
    expect(detail.history[1]).toMatchObject({ by: null, note: 'Payment confirmed' });
    expect(detail.actions).toEqual({
      next: { to: 'CONFIRMED', label: 'Confirm order', needsTracking: false },
      cancel: 'REFUND',
      canRefund: true,
      fullRefundAllowed: true,
      refundable: '600.00',
    });
    expect(JSON.stringify(res.body)).not.toMatch(/accessTokenHash|gatewayPayload|KEY_SECRET/);
  });

  it('offers only cancel for an unpaid order', async () => {
    const { orderId } = await placeUnpaid();
    const detail = (await api.get(`/api/admin/orders/${orderId}`)).body.order;
    expect(detail.actions).toMatchObject({ next: null, cancel: 'UNPAID', canRefund: false, refundable: '0.00' });
  });

  it('links an order to the signed-in customer', async () => {
    const customer = await createUser({ email: 'asha@example.com' });
    const order = await paid();
    await prisma.order.update({ where: { id: order.orderId }, data: { userId: customer.id } });
    const detail = (await api.get(`/api/admin/orders/${order.orderId}`)).body.order;
    expect(detail.customer).toEqual({ id: customer.id, name: 'Test', email: 'asha@example.com' });
  });

  it('answers 404 for an unknown order and 400 for a malformed id', async () => {
    expect((await api.get(`/api/admin/orders/${UNKNOWN_ID}`)).status).toBe(404);
    expect((await api.get('/api/admin/orders/not-an-id')).status).toBe(400);
  });

  it('keeps an internal note', async () => {
    const { orderId } = await paid();
    const saved = await api.patch(`/api/admin/orders/${orderId}`).send({ adminNote: '  Customer wants gift wrap  ' });
    expect(saved.status).toBe(200);
    expect(saved.body.order.adminNote).toBe('Customer wants gift wrap');

    const cleared = await api.patch(`/api/admin/orders/${orderId}`).send({ adminNote: '' });
    expect(cleared.body.order.adminNote).toBeNull();

    expect((await api.patch(`/api/admin/orders/${orderId}`).send({ adminNote: 'x'.repeat(2001) })).status).toBe(400);
    expect((await api.patch(`/api/admin/orders/${orderId}`).send({ adminNote: 'ok', status: 'DELIVERED' })).status).toBe(400);
    expect((await api.patch(`/api/admin/orders/${UNKNOWN_ID}`).send({ adminNote: 'ok' })).status).toBe(404);
  });
});

describe('moving an order forward', () => {
  it('walks Paid, Confirmed, Packed, Shipped, Delivered and records who did it', async () => {
    const { orderId } = await paid();

    for (const to of ['CONFIRMED', 'PACKED'] as const) {
      const res = await advance(orderId, { to });
      expect(res.status).toBe(200);
      expect(res.body.order.status).toBe(to);
    }

    const shipped = await advance(orderId, { to: 'SHIPPED', carrier: ' DTDC ', trackingNumber: 'D123456789', trackingUrl: 'https://track.example.com/D123456789' });
    expect(shipped.status).toBe(200);
    expect(shipped.body.order.status).toBe('SHIPPED');
    expect(shipped.body.order.shipments).toEqual([
      expect.objectContaining({ carrier: 'DTDC', trackingNumber: 'D123456789', trackingUrl: 'https://track.example.com/D123456789', deliveredAt: null }),
    ]);
    expect(shipped.body.order.shipments[0].shippedAt).toBeTruthy();
    expect(shipped.body.order.actions.next).toEqual({ to: 'DELIVERED', label: 'Mark delivered', needsTracking: false });

    const delivered = await advance(orderId, { to: 'DELIVERED' });
    expect(delivered.body.order.status).toBe('DELIVERED');
    expect(delivered.body.order.shipments[0].deliveredAt).toBeTruthy();
    expect(delivered.body.order.actions.next).toBeNull();

    const history = await prisma.orderStatusHistory.findMany({ where: { orderId }, orderBy: { createdAt: 'asc' } });
    expect(history.map((h) => h.toStatus)).toEqual(['PENDING_PAYMENT', 'PAID', 'CONFIRMED', 'PACKED', 'SHIPPED', 'DELIVERED']);
    expect(history.slice(2).every((h) => h.changedById === adminId)).toBe(true);
  });

  it('does not allow skipping a step or repeating one', async () => {
    const { orderId } = await paid();
    expect((await advance(orderId, { to: 'PACKED' })).status).toBe(409);
    expect((await ship(orderId)).status).toBe(409);
    expect((await advance(orderId, { to: 'DELIVERED' })).status).toBe(409);
    expect((await advance(orderId, { to: 'CONFIRMED' })).status).toBe(200);

    const again = await advance(orderId, { to: 'CONFIRMED' });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ORDER_STATE_CHANGED');
    expect((await statusOf(orderId)).status).toBe('CONFIRMED');
  });

  it('lets only one of two simultaneous clicks through', async () => {
    const { orderId } = await paid();
    const results = await Promise.all([advance(orderId, { to: 'CONFIRMED' }), advance(orderId, { to: 'CONFIRMED' })]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.orderStatusHistory.count({ where: { orderId, toStatus: 'CONFIRMED' } })).toBe(1);
  });

  it('refuses to move an order that is not paid', async () => {
    const { orderId } = await placeUnpaid();
    const res = await advance(orderId, { to: 'CONFIRMED' });
    expect(res.status).toBe(409);
    expect((await statusOf(orderId)).status).toBe('PENDING_PAYMENT');
  });

  it('needs a courier and tracking number to ship', async () => {
    const { orderId } = await paid();
    await moveTo(orderId, 'PACKED');

    const res = await advance(orderId, { to: 'SHIPPED' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d: { field: string }) => d.field).sort()).toEqual(['carrier', 'trackingNumber']);
    expect((await advance(orderId, { to: 'SHIPPED', carrier: 'DTDC', trackingNumber: '   ' })).status).toBe(400);
    expect((await statusOf(orderId)).status).toBe('PACKED');
    expect(await prisma.shipment.count()).toBe(0);
  });

  it('accepts only web links as a tracking link', async () => {
    const { orderId } = await paid();
    await moveTo(orderId, 'PACKED');
    for (const url of ['javascript:alert(1)', 'ftp://files.example.com/x', 'not a link']) {
      expect((await advance(orderId, { to: 'SHIPPED', carrier: 'DTDC', trackingNumber: '1', trackingUrl: url })).status).toBe(400);
    }
    const ok = await advance(orderId, { to: 'SHIPPED', carrier: 'DTDC', trackingNumber: '1', trackingUrl: '' });
    expect(ok.status).toBe(200);
    expect(ok.body.order.shipments[0].trackingUrl).toBeNull();
  });

  it('rejects unknown targets and extra fields', async () => {
    const { orderId } = await paid();
    expect((await advance(orderId, { to: 'PAID' })).status).toBe(400);
    expect((await advance(orderId, { to: 'CANCELLED' })).status).toBe(400);
    expect((await advance(orderId, { to: 'CONFIRMED', total: 1 })).status).toBe(400);
    expect((await advance(UNKNOWN_ID, { to: 'CONFIRMED' })).status).toBe(404);
  });
});

describe('cancelling', () => {
  it('cancels an unpaid order and gives the stock back', async () => {
    const { orderId, variantId } = await placeUnpaid();
    expect(await stockOf(variantId)).toBe(9);

    const res = await api.post(`/api/admin/orders/${orderId}/cancel`).send({ reason: 'Customer asked to cancel' });
    expect(res.status).toBe(200);
    expect(res.body.order).toMatchObject({ status: 'CANCELLED', paymentStatus: 'PENDING', cancellationReason: 'Cancelled by admin: Customer asked to cancel' });
    expect(await stockOf(variantId)).toBe(10);
    expect(await prisma.refund.count()).toBe(0);

    const last = res.body.order.history.at(-1);
    expect(last).toMatchObject({ from: 'PENDING_PAYMENT', to: 'CANCELLED', by: 'Test' });
  });

  it('cancels a paid order before shipping: starts a full refund and restocks at once', async () => {
    gateway.refundStatus = 'pending';
    const { orderId, variantId, gatewayPaymentId } = await paid({ qty: 2 });
    expect(await stockOf(variantId)).toBe(8);

    const res = await api.post(`/api/admin/orders/${orderId}/cancel`).send({ reason: 'Customer changed their mind' });
    expect(res.status).toBe(200);
    expect(res.body.order).toMatchObject({ status: 'REFUND_PENDING', paymentStatus: 'PAID', cancellationReason: 'Customer changed their mind' });
    expect(res.body.order.cancelledAt).toBeTruthy();
    expect(res.body.order.refunds).toEqual([expect.objectContaining({ amount: '600.00', status: 'PENDING', initiatedBy: 'Test' })]);
    expect(res.body.order.actions).toMatchObject({ next: null, cancel: null, canRefund: false, refundable: '0.00' });

    // 600.00 rupees is 60000 paise, sent once, with an idempotency key.
    expect(gateway.refunds).toEqual([expect.objectContaining({ paymentId: gatewayPaymentId, amountPaise: 60000 })]);
    expect(await stockOf(variantId)).toBe(10);
    const ledger = await prisma.inventoryTransaction.findMany({ where: { orderId, reason: 'RELEASED' } });
    expect(ledger.map((l) => l.quantityChange)).toEqual([2]);
  });

  it('completes when Razorpay reports the refund as processed', async () => {
    const { orderId } = await paid();
    const res = await api.post(`/api/admin/orders/${orderId}/cancel`).send({ reason: 'Out of stock' });
    expect(res.status).toBe(200);
    expect(res.body.order).toMatchObject({ status: 'REFUNDED', paymentStatus: 'REFUNDED' });
    expect(res.body.order.refunds[0]).toMatchObject({ status: 'PROCESSED' });
    expect(res.body.order.history.map((h: { to: string }) => h.to)).toEqual(['PENDING_PAYMENT', 'PAID', 'REFUND_PENDING', 'REFUNDED']);
  });

  it('finishes a pending refund later by asking Razorpay, with no webhook', async () => {
    gateway.refundStatus = 'pending';
    const { orderId } = await paid();
    await api.post(`/api/admin/orders/${orderId}/cancel`).send({ reason: 'Out of stock' });
    await reconcilePendingRefunds();
    expect(await statusOf(orderId)).toEqual({ status: 'REFUND_PENDING', paymentStatus: 'PAID' });

    gateway.refundStates.set(gateway.refunds[0]!.id, 'processed');
    await reconcilePendingRefunds();
    expect(await statusOf(orderId)).toEqual({ status: 'REFUNDED', paymentStatus: 'REFUNDED' });
    expect((await refundsOf(orderId))[0]).toMatchObject({ status: 'PROCESSED' });
  });

  it('keeps the refund and retries it when Razorpay cannot be reached', async () => {
    const { orderId, variantId } = await paid();
    gateway.down = true;

    const res = await api.post(`/api/admin/orders/${orderId}/cancel`).send({ reason: 'Out of stock' });
    expect(res.status).toBe(200);
    expect(res.body.order.status).toBe('REFUND_PENDING');
    expect(await stockOf(variantId)).toBe(10);
    const [refund] = await refundsOf(orderId);
    expect(refund).toMatchObject({ status: 'PENDING', gatewayRefundId: null });

    gateway.down = false;
    await prisma.refund.update({ where: { id: refund!.id }, data: { createdAt: new Date(Date.now() - 5 * 60_000) } });
    await retryPendingRefunds();
    expect(await statusOf(orderId)).toEqual({ status: 'REFUNDED', paymentStatus: 'REFUNDED' });
    expect(gateway.refunds).toHaveLength(1);
  });

  it('refuses to cancel once shipped or delivered', async () => {
    const shipped = await paid({ name: 'A' });
    await moveTo(shipped.orderId, 'SHIPPED');
    const res = await api.post(`/api/admin/orders/${shipped.orderId}/cancel`).send({ reason: 'Too late' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ORDER_SHIPPED');

    const delivered = await paid({ name: 'B' });
    await moveTo(delivered.orderId, 'DELIVERED');
    expect((await api.post(`/api/admin/orders/${delivered.orderId}/cancel`).send({ reason: 'Too late' })).status).toBe(409);
    expect(gateway.refunds).toHaveLength(0);
  });

  it('cannot cancel twice, even at the same moment', async () => {
    gateway.refundStatus = 'pending';
    const { orderId, variantId } = await paid();
    const results = await Promise.all([
      api.post(`/api/admin/orders/${orderId}/cancel`).send({ reason: 'First' }),
      api.post(`/api/admin/orders/${orderId}/cancel`).send({ reason: 'Second' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await refundsOf(orderId)).toHaveLength(1);
    expect(gateway.refunds).toHaveLength(1);
    // Stock came back once, not twice.
    expect(await stockOf(variantId)).toBe(10);
  });

  it('needs a reason and refuses cancelled or unknown orders', async () => {
    const { orderId } = await placeUnpaid();
    expect((await api.post(`/api/admin/orders/${orderId}/cancel`).send({})).status).toBe(400);
    expect((await api.post(`/api/admin/orders/${orderId}/cancel`).send({ reason: '   ' })).status).toBe(400);
    expect((await api.post(`/api/admin/orders/${orderId}/cancel`).send({ reason: 'ok', extra: 1 })).status).toBe(400);
    expect((await api.post(`/api/admin/orders/${orderId}/cancel`).send({ reason: 'ok' })).status).toBe(200);
    expect((await api.post(`/api/admin/orders/${orderId}/cancel`).send({ reason: 'again' })).status).toBe(409);
    expect((await api.post(`/api/admin/orders/${UNKNOWN_ID}/cancel`).send({ reason: 'ok' })).status).toBe(404);
  });

  it('releases the stock exactly once when an unpaid order is cancelled', async () => {
    const { orderId, variantId } = await placeUnpaid();
    await api.post(`/api/admin/orders/${orderId}/cancel`).send({ reason: 'Cancelled' });
    expect(await stockOf(variantId)).toBe(10);
    expect(await prisma.inventoryTransaction.count({ where: { orderId, reason: 'RELEASED' } })).toBe(1);
  });

  it('will not cancel an unpaid order that has captured money, because a person must look at it', async () => {
    const { orderId, guest, token, variantId } = await placeUnpaid();
    const started = await guest.post(`/api/orders/${orderId}/pay`).set('X-Order-Token', token);
    const gatewayOrderId = started.body.payment.gatewayOrderId as string;
    // The customer paid 1 rupee instead of 340.
    const payment = gateway.pay(gatewayOrderId, { amount: 100 });
    const verified = await guest
      .post(`/api/orders/${orderId}/verify`)
      .set('X-Order-Token', token)
      .send({ razorpay_order_id: gatewayOrderId, razorpay_payment_id: payment.id, razorpay_signature: signPayment(gatewayOrderId, payment.id) });
    expect(verified.body.order.status).toBe('PENDING_PAYMENT');

    const detail = (await api.get(`/api/admin/orders/${orderId}`)).body.order;
    expect(detail.paymentNeedsReview).toBe(true);
    expect(detail.actions).toMatchObject({ cancel: null, canRefund: false });

    const res = await api.post(`/api/admin/orders/${orderId}/cancel`).send({ reason: 'Wrong amount' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PAYMENT_NEEDS_REVIEW');
    expect((await statusOf(orderId)).status).toBe('PENDING_PAYMENT');
    expect(await stockOf(variantId)).toBe(9);
  });
});

describe('refunding', () => {
  it('refunds part of an order and leaves it in progress', async () => {
    gateway.refundStatus = 'pending';
    const { orderId, variantId } = await paid();

    const res = await api.post(`/api/admin/orders/${orderId}/refund`).send({ amount: 100, reason: 'Small scratch on the frame' });
    expect(res.status).toBe(200);
    expect(res.body.order.status).toBe('PAID');
    expect(res.body.order.refunds).toEqual([expect.objectContaining({ amount: '100.00', status: 'PENDING', reason: 'Small scratch on the frame' })]);
    expect(res.body.order.actions).toMatchObject({ canRefund: true, refundable: '240.00', cancel: 'REFUND', next: { to: 'CONFIRMED' } });
    expect(gateway.refunds[0]).toMatchObject({ amountPaise: 10000 });
    expect(await stockOf(variantId)).toBe(9);
    expect(res.body.order.history.at(-1)).toMatchObject({ from: 'PAID', to: 'PAID', note: 'Refund of ₹100.00 started: Small scratch on the frame' });

    gateway.refundStates.set(gateway.refunds[0]!.id, 'processed');
    await reconcilePendingRefunds();
    expect(await statusOf(orderId)).toEqual({ status: 'PAID', paymentStatus: 'PARTIALLY_REFUNDED' });
  });

  it('never refunds more than was paid, counting earlier refunds', async () => {
    const { orderId } = await paid();
    expect((await api.post(`/api/admin/orders/${orderId}/refund`).send({ amount: '340.01', reason: 'Too much' })).status).toBe(400);
    expect((await api.post(`/api/admin/orders/${orderId}/refund`).send({ amount: 200, reason: 'Part' })).status).toBe(200);

    const tooMuch = await api.post(`/api/admin/orders/${orderId}/refund`).send({ amount: 140.5, reason: 'Too much' });
    expect(tooMuch.status).toBe(400);
    expect(tooMuch.body.error).toMatchObject({ code: 'REFUND_TOO_LARGE', message: 'You can refund at most ₹140.00' });
    expect(gateway.refunds).toHaveLength(1);

    const rest = await api.post(`/api/admin/orders/${orderId}/refund`).send({ reason: 'The rest' });
    expect(rest.status).toBe(200);
    expect(gateway.refunds.map((r) => r.amountPaise)).toEqual([20000, 14000]);
    expect(await statusOf(orderId)).toEqual({ status: 'REFUNDED', paymentStatus: 'REFUNDED' });

    const after = await api.post(`/api/admin/orders/${orderId}/refund`).send({ reason: 'Again' });
    expect(after.status).toBe(409);
    expect(gateway.refunds).toHaveLength(2);
  });

  it('treats a full refund before shipping as a cancellation and restocks', async () => {
    const { orderId, variantId } = await paid();
    const res = await api.post(`/api/admin/orders/${orderId}/refund`).send({ amount: '340.00', reason: 'Could not make it' });
    expect(res.status).toBe(200);
    expect(res.body.order.status).toBe('REFUNDED');
    expect(res.body.order.cancelledAt).toBeTruthy();
    expect(await stockOf(variantId)).toBe(10);
  });

  it('refunds a delivered order as an approved return without restocking', async () => {
    const { orderId, variantId } = await paid();
    await moveTo(orderId, 'DELIVERED');
    expect(await stockOf(variantId)).toBe(9);

    gateway.refundStatus = 'pending';
    const res = await api.post(`/api/admin/orders/${orderId}/refund`).send({ reason: 'Arrived damaged' });
    expect(res.status).toBe(200);
    expect(res.body.order).toMatchObject({ status: 'REFUND_PENDING', cancelledAt: null, cancellationReason: null });
    expect(res.body.order.history.at(-1).note).toBe('Return approved: Arrived damaged. Refund of ₹340.00 started.');
    // Returned goods may be damaged, so the admin puts them back on the shelf with the stock screen.
    expect(await stockOf(variantId)).toBe(9);
  });

  it('allows only a partial refund while the parcel is on its way', async () => {
    const { orderId } = await paid();
    await moveTo(orderId, 'SHIPPED');
    const detail = (await api.get(`/api/admin/orders/${orderId}`)).body.order;
    expect(detail.actions).toMatchObject({ canRefund: true, fullRefundAllowed: false, cancel: null });

    const full = await api.post(`/api/admin/orders/${orderId}/refund`).send({ reason: 'Lost' });
    expect(full.status).toBe(409);
    expect(full.body.error.code).toBe('ORDER_SHIPPED');
    expect(gateway.refunds).toHaveLength(0);

    const part = await api.post(`/api/admin/orders/${orderId}/refund`).send({ amount: 50, reason: 'Goodwill for the delay' });
    expect(part.status).toBe(200);
    expect(part.body.order.status).toBe('SHIPPED');
  });

  it('lets the admin try again after Razorpay rejected a refund', async () => {
    gateway.refundStatus = 'failed';
    const { orderId } = await paid();
    await api.post(`/api/admin/orders/${orderId}/cancel`).send({ reason: 'Out of stock' });

    const stuck = (await api.get(`/api/admin/orders/${orderId}`)).body.order;
    expect(stuck.status).toBe('REFUND_PENDING');
    expect(stuck.refunds).toEqual([expect.objectContaining({ status: 'FAILED' })]);
    expect(stuck.actions).toMatchObject({ canRefund: true, refundable: '340.00', cancel: null });

    gateway.refundStatus = 'processed';
    const retry = await api.post(`/api/admin/orders/${orderId}/refund`).send({ reason: 'Trying again' });
    expect(retry.status).toBe(200);
    expect(retry.body.order).toMatchObject({ status: 'REFUNDED', paymentStatus: 'REFUNDED' });
    expect(retry.body.order.refunds.map((r: { status: string }) => r.status)).toEqual(['FAILED', 'PROCESSED']);
    expect(gateway.refunds).toHaveLength(2);
  });

  it('refuses orders with no payment and bad input', async () => {
    const unpaid = await placeUnpaid();
    expect((await api.post(`/api/admin/orders/${unpaid.orderId}/refund`).send({ reason: 'Nothing paid' })).status).toBe(409);

    const { orderId } = await paid();
    for (const body of [
      { amount: 0, reason: 'Zero' },
      { amount: -5, reason: 'Negative' },
      { amount: '1.234', reason: 'Fractions of a paisa' },
      { amount: 'abc', reason: 'Text' },
      { amount: 10 },
      { amount: 10, reason: '   ' },
      { amount: 10, reason: 'ok', orderId: UNKNOWN_ID },
    ]) {
      expect((await api.post(`/api/admin/orders/${orderId}/refund`).send(body)).status).toBe(400);
    }
    expect((await api.post(`/api/admin/orders/${UNKNOWN_ID}/refund`).send({ reason: 'ok' })).status).toBe(404);
    expect(gateway.refunds).toHaveLength(0);
  });
});

describe('payment and refund bookkeeping', () => {
  it('counts a refund once even if Razorpay reports it twice', async () => {
    gateway.refundStatus = 'pending';
    const { orderId } = await paid();
    await api.post(`/api/admin/orders/${orderId}/refund`).send({ amount: 100, reason: 'Part' });
    gateway.refundStates.set(gateway.refunds[0]!.id, 'processed');
    await reconcilePendingRefunds();
    await reconcilePendingRefunds();

    expect(await refundsOf(orderId)).toHaveLength(1);
    expect(await statusOf(orderId)).toEqual({ status: 'PAID', paymentStatus: 'PARTIALLY_REFUNDED' });
  });
});
