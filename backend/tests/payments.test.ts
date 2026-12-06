import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { setPaymentGateway, type GatewayPayment } from '../src/lib/razorpay';
import { expireUnpaidOrders } from '../src/services/order-expiry.service';
import { retryPendingRefunds } from '../src/services/refund.service';
import { FakeGateway } from './fake-gateway';
import { closeDatabase, createCatalogGroups, createUser, resetDatabase } from './helpers';
import { checkoutBody, product, UNKNOWN_ID, visitor, type Visitor } from './shop-helpers';

let app: ReturnType<typeof createApp>;
let gateway: FakeGateway;

const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET!;
const WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET!;
const sign = (gatewayOrderId: string, paymentId: string) => createHmac('sha256', KEY_SECRET).update(`${gatewayOrderId}|${paymentId}`).digest('hex');
const PAST = () => new Date(Date.now() - 60_000);

interface Placed {
  variantId: string;
  guest: Visitor;
  order: { id: string; number: string };
  token: string;
}

// Price 300 and one unit gives a total of 340.00 (shipping 40), which is 34000 paise.
async function placeOrder(opts: { stock?: number; qty?: number; track?: boolean } = {}): Promise<Placed> {
  const p = await product({ name: 'Lamp', variants: [{ price: 300, stock: opts.stock ?? 10, track: opts.track ?? true }] });
  const guest = visitor(app);
  await guest.post('/api/cart/items').send({ variantId: p.variantId, quantity: opts.qty ?? 1 });
  const res = await guest.post('/api/checkout').send(checkoutBody());
  expect(res.status).toBe(201);
  return { variantId: p.variantId, guest, order: res.body.order, token: res.body.trackingToken };
}

const start = (placed: Placed) => placed.guest.post(`/api/orders/${placed.order.id}/pay`).set('X-Order-Token', placed.token);

async function startOk(placed: Placed) {
  const res = await start(placed);
  expect(res.status).toBe(200);
  return res.body.payment.gatewayOrderId as string;
}

const verify = (placed: Placed, gatewayOrderId: string, paymentId: string, signature = sign(gatewayOrderId, paymentId)) =>
  placed.guest
    .post(`/api/orders/${placed.order.id}/verify`)
    .set('X-Order-Token', placed.token)
    .send({ razorpay_order_id: gatewayOrderId, razorpay_payment_id: paymentId, razorpay_signature: signature });

const orderRow = (id: string) => prisma.order.findUniqueOrThrow({ where: { id } });
const stockOf = async (variantId: string) => (await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } })).stockQuantity;
const historyOf = (orderId: string) => prisma.orderStatusHistory.findMany({ where: { orderId }, orderBy: { createdAt: 'asc' } });
const expireNow = (orderId: string) => prisma.order.update({ where: { id: orderId }, data: { expiresAt: PAST() } });

function sendWebhook(event: object, opts: { id?: string; secret?: string; signature?: string; body?: string } = {}) {
  const raw = opts.body ?? JSON.stringify(event);
  const signature = opts.signature ?? createHmac('sha256', opts.secret ?? WEBHOOK_SECRET).update(raw).digest('hex');
  return request(app)
    .post('/api/webhooks/razorpay')
    .set('Content-Type', 'application/json')
    .set('X-Razorpay-Signature', signature)
    .set('X-Razorpay-Event-Id', opts.id ?? randomUUID())
    .send(raw);
}

const paymentEvent = (event: string, p: GatewayPayment) => ({
  entity: 'event',
  event,
  payload: {
    payment: {
      entity: { id: p.id, order_id: p.orderId, amount: p.amount, currency: p.currency, status: p.status, method: p.method, error_code: p.errorCode, error_description: p.errorDescription },
    },
  },
});

const refundEvent = (event: string, refund: { id: string; payment_id: string; amount: number; status: string }) => ({
  entity: 'event',
  event,
  payload: { refund: { entity: refund } },
});

beforeEach(async () => {
  app = createApp();
  gateway = new FakeGateway();
  setPaymentGateway(gateway);
  await resetDatabase();
  await createCatalogGroups();
  await prisma.storeSetting.create({ data: { key: 'shipping', value: { flat_fee: 40, free_above: 499, currency: 'INR' } } });
});

afterAll(async () => {
  setPaymentGateway(undefined);
  await closeDatabase();
});

describe('starting a payment', () => {
  it('creates a gateway order for the exact total in paise and records an open attempt', async () => {
    const placed = await placeOrder();
    const res = await start(placed);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.payment).toMatchObject({
      keyId: 'rzp_test_unit_tests',
      amount: 34000,
      currency: 'INR',
      prefill: { email: 'buyer@example.com', contact: '+919876543210' },
    });
    // The secret never leaves the server.
    expect(JSON.stringify(res.body)).not.toContain(KEY_SECRET);

    const gatewayOrder = gateway.orders.get(res.body.payment.gatewayOrderId)!;
    expect(gatewayOrder).toMatchObject({ amountPaise: 34000, currency: 'INR' });
    expect(gatewayOrder.receipt).toMatch(new RegExp(`^${placed.order.number}-[a-z0-9]+$`));

    const attempt = await prisma.payment.findUniqueOrThrow({ where: { gatewayOrderId: res.body.payment.gatewayOrderId } });
    expect(attempt).toMatchObject({ orderId: placed.order.id, status: 'CREATED', provider: 'RAZORPAY', currency: 'INR' });
    expect(attempt.amount.toFixed(2)).toBe('340.00');
  });

  it('reuses the open attempt when called again', async () => {
    const placed = await placeOrder();
    const first = await startOk(placed);
    const second = await startOk(placed);
    expect(second).toBe(first);
    expect(gateway.orders.size).toBe(1);
    expect(await prisma.payment.count()).toBe(1);
  });

  it('works for a signed-in owner and is hidden from everyone else', async () => {
    const p = await product();
    await createUser({ email: 'ann@example.com' });
    const ann = visitor(app);
    await ann.login('ann@example.com');
    await ann.post('/api/cart/items').send({ variantId: p.variantId });
    const orderId = (await ann.post('/api/checkout').send(checkoutBody())).body.order.id;

    expect((await ann.post(`/api/orders/${orderId}/pay`)).status).toBe(200);
    expect((await visitor(app).post(`/api/orders/${orderId}/pay`)).status).toBe(404);
    await createUser({ email: 'bob@example.com' });
    const bob = visitor(app);
    await bob.login('bob@example.com');
    expect((await bob.post(`/api/orders/${orderId}/pay`)).status).toBe(404);
    expect((await ann.post(`/api/orders/${UNKNOWN_ID}/pay`)).status).toBe(404);
    expect(gateway.orders.size).toBe(1);
  });

  it('refuses orders that are paid, cancelled or out of time', async () => {
    for (const status of ['PAID', 'CANCELLED'] as const) {
      const placed = await placeOrder();
      await prisma.order.update({ where: { id: placed.order.id }, data: { status } });
      const res = await start(placed);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('ORDER_NOT_PAYABLE');
    }

    const late = await placeOrder();
    await expireNow(late.order.id);
    const res = await start(late);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ORDER_EXPIRED');
    expect(gateway.orders.size).toBe(0);
  });

  it('answers 502 when the payment service is down and records nothing', async () => {
    const placed = await placeOrder();
    gateway.down = true;
    const res = await start(placed);
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('PAYMENT_GATEWAY_ERROR');
    expect(await prisma.payment.count()).toBe(0);
    expect((await orderRow(placed.order.id)).status).toBe('PENDING_PAYMENT');
  });

  it('answers 503 when online payment is switched off', async () => {
    const placed = await placeOrder();
    setPaymentGateway(null);
    const res = await start(placed);
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('PAYMENTS_NOT_CONFIGURED');
  });

  it('opens a new gateway order for a retry after a failed attempt', async () => {
    const placed = await placeOrder();
    const first = await startOk(placed);
    const failed = gateway.pay(first, { status: 'failed', error: { code: 'BAD_REQUEST_ERROR', description: 'Payment failed' } });
    expect((await sendWebhook(paymentEvent('payment.failed', failed))).status).toBe(200);
    expect((await orderRow(placed.order.id)).status).toBe('PAYMENT_FAILED');

    const second = await startOk(placed);
    expect(second).not.toBe(first);
    expect(gateway.orders.size).toBe(2);
    expect((await orderRow(placed.order.id)).status).toBe('PENDING_PAYMENT');
    expect((await historyOf(placed.order.id)).map((h) => `${h.fromStatus}>${h.toStatus}`)).toEqual([
      'null>PENDING_PAYMENT',
      'PENDING_PAYMENT>PAYMENT_FAILED',
      'PAYMENT_FAILED>PENDING_PAYMENT',
    ]);

    const paid = gateway.pay(second);
    expect((await verify(placed, second, paid.id)).body.order.status).toBe('PAID');
    const attempts = await prisma.payment.findMany({ orderBy: { createdAt: 'asc' } });
    expect(attempts.map((a) => a.status)).toEqual(['FAILED', 'CAPTURED']);
    expect(attempts[0]).toMatchObject({ failureCode: 'BAD_REQUEST_ERROR', failureReason: 'Payment failed', gatewayPaymentId: failed.id });
  });
});

describe('verifying a payment from the browser', () => {
  it('confirms a captured payment once the signature checks out', async () => {
    const placed = await placeOrder({ stock: 10, qty: 1 });
    const gatewayOrderId = await startOk(placed);
    const payment = gateway.pay(gatewayOrderId, { method: 'upi' });

    const res = await verify(placed, gatewayOrderId, payment.id);

    expect(res.status).toBe(200);
    expect(res.body.order).toMatchObject({ status: 'PAID', paymentStatus: 'PAID' });
    const order = await orderRow(placed.order.id);
    expect(order.paidAt).not.toBeNull();
    const attempt = await prisma.payment.findUniqueOrThrow({ where: { gatewayOrderId } });
    expect(attempt).toMatchObject({ status: 'CAPTURED', gatewayPaymentId: payment.id, method: 'upi', failureCode: null });
    expect(attempt.verifiedAt).not.toBeNull();
    expect(JSON.stringify(attempt.gatewayPayload)).not.toMatch(/card|email|contact/i);
    expect((await historyOf(placed.order.id)).map((h) => h.toStatus)).toEqual(['PENDING_PAYMENT', 'PAID']);
    // The stock was taken when the order was placed and stays taken.
    expect(await stockOf(placed.variantId)).toBe(9);
  });

  it('captures an authorised payment first', async () => {
    const placed = await placeOrder();
    const gatewayOrderId = await startOk(placed);
    const payment = gateway.pay(gatewayOrderId, { status: 'authorized' });

    const res = await verify(placed, gatewayOrderId, payment.id);

    expect(res.body.order.status).toBe('PAID');
    expect(gateway.captureCalls).toEqual([payment.id]);
  });

  it('confirms only once when the browser repeats itself', async () => {
    const placed = await placeOrder();
    const gatewayOrderId = await startOk(placed);
    const payment = gateway.pay(gatewayOrderId);

    expect((await verify(placed, gatewayOrderId, payment.id)).status).toBe(200);
    expect((await verify(placed, gatewayOrderId, payment.id)).body.order.status).toBe('PAID');
    expect((await historyOf(placed.order.id)).filter((h) => h.toStatus === 'PAID')).toHaveLength(1);
  });

  it('refuses a wrong signature and a signature made for another order', async () => {
    const placed = await placeOrder();
    const other = await placeOrder();
    const gatewayOrderId = await startOk(placed);
    const otherGatewayOrderId = await startOk(other);
    const payment = gateway.pay(gatewayOrderId);

    const wrong = await verify(placed, gatewayOrderId, payment.id, 'f'.repeat(64));
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe('INVALID_SIGNATURE');

    const forged = await verify(placed, gatewayOrderId, payment.id, sign(otherGatewayOrderId, payment.id));
    expect(forged.body.error.code).toBe('INVALID_SIGNATURE');

    // Another order's gateway id, even with a perfectly valid signature for it, is not accepted on this order.
    const mixed = await verify(placed, otherGatewayOrderId, payment.id);
    expect(mixed.status).toBe(400);
    expect(mixed.body.error.code).toBe('INVALID_PAYMENT');

    expect((await orderRow(placed.order.id)).status).toBe('PENDING_PAYMENT');
    expect(gateway.fetchCalls).toBe(0);
  });

  it('does not confirm when the gateway reports no captured payment', async () => {
    const placed = await placeOrder();
    const gatewayOrderId = await startOk(placed);
    const payment = gateway.pay(gatewayOrderId, { status: 'created' });

    const res = await verify(placed, gatewayOrderId, payment.id);

    expect(res.status).toBe(200);
    expect(res.body.order.status).toBe('PENDING_PAYMENT');
    expect((await prisma.payment.findUniqueOrThrow({ where: { gatewayOrderId } })).status).toBe('CREATED');
  });

  it('holds an order for review when the captured amount is not the total', async () => {
    const placed = await placeOrder();
    const gatewayOrderId = await startOk(placed);
    const payment = gateway.pay(gatewayOrderId, { amount: 100 });

    const res = await verify(placed, gatewayOrderId, payment.id);

    expect(res.body.order.status).toBe('PENDING_PAYMENT');
    const attempt = await prisma.payment.findUniqueOrThrow({ where: { gatewayOrderId } });
    expect(attempt).toMatchObject({ status: 'CAPTURED', failureCode: 'AMOUNT_MISMATCH' });
    expect((await orderRow(placed.order.id)).adminNote).toContain('does not match');
  });

  it('is hidden from strangers and needs all three fields', async () => {
    const placed = await placeOrder();
    const gatewayOrderId = await startOk(placed);
    const payment = gateway.pay(gatewayOrderId);

    const stranger = await visitor(app)
      .post(`/api/orders/${placed.order.id}/verify`)
      .send({ razorpay_order_id: gatewayOrderId, razorpay_payment_id: payment.id, razorpay_signature: sign(gatewayOrderId, payment.id) });
    expect(stranger.status).toBe(404);

    const missing = await placed.guest.post(`/api/orders/${placed.order.id}/verify`).set('X-Order-Token', placed.token).send({ razorpay_order_id: gatewayOrderId });
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('VALIDATION_ERROR');
    expect((await orderRow(placed.order.id)).status).toBe('PENDING_PAYMENT');
  });

  it('answers 502 and changes nothing when the gateway cannot be asked', async () => {
    const placed = await placeOrder();
    const gatewayOrderId = await startOk(placed);
    const payment = gateway.pay(gatewayOrderId);
    gateway.down = true;

    const res = await verify(placed, gatewayOrderId, payment.id);

    expect(res.status).toBe(502);
    expect((await orderRow(placed.order.id)).status).toBe('PENDING_PAYMENT');
  });
});

describe('webhooks', () => {
  it('refuses a missing, wrong or tampered signature and stores nothing', async () => {
    const placed = await placeOrder();
    const payment = gateway.pay(await startOk(placed));
    const event = paymentEvent('payment.captured', payment);

    expect((await sendWebhook(event, { signature: 'f'.repeat(64) })).status).toBe(400);
    expect((await sendWebhook(event, { secret: 'some-other-secret' })).status).toBe(400);
    const unsigned = await request(app).post('/api/webhooks/razorpay').set('Content-Type', 'application/json').set('X-Razorpay-Event-Id', 'e1').send(JSON.stringify(event));
    expect(unsigned.status).toBe(400);
    const signed = createHmac('sha256', WEBHOOK_SECRET).update(JSON.stringify(event)).digest('hex');
    expect((await sendWebhook(event, { signature: signed, body: JSON.stringify(event).replace('captured', 'authorized') })).status).toBe(400);

    expect(await prisma.paymentWebhookEvent.count()).toBe(0);
    expect((await orderRow(placed.order.id)).status).toBe('PENDING_PAYMENT');
  });

  it('confirms a captured payment even if the browser never came back', async () => {
    const placed = await placeOrder();
    const payment = gateway.pay(await startOk(placed));

    const res = await sendWebhook(paymentEvent('payment.captured', payment), { id: 'evt_1' });

    expect(res.status).toBe(200);
    expect((await orderRow(placed.order.id)).status).toBe('PAID');
    const stored = await prisma.paymentWebhookEvent.findFirstOrThrow();
    expect(stored).toMatchObject({ provider: 'RAZORPAY', eventId: 'evt_1', eventType: 'payment.captured', status: 'PROCESSED' });
    expect(stored.processedAt).not.toBeNull();
  });

  it('treats order.paid and payment.authorized the same way', async () => {
    const a = await placeOrder();
    const paidA = gateway.pay(await startOk(a));
    expect((await sendWebhook(paymentEvent('order.paid', paidA))).status).toBe(200);
    expect((await orderRow(a.order.id)).status).toBe('PAID');

    const b = await placeOrder();
    const authorizedB = gateway.pay(await startOk(b), { status: 'authorized' });
    expect((await sendWebhook(paymentEvent('payment.authorized', authorizedB))).status).toBe(200);
    expect((await orderRow(b.order.id)).status).toBe('PAID');
    expect(gateway.captureCalls).toEqual([authorizedB.id]);
  });

  it('handles a repeated delivery only once', async () => {
    const placed = await placeOrder();
    const payment = gateway.pay(await startOk(placed));
    const event = paymentEvent('payment.captured', payment);

    expect((await sendWebhook(event, { id: 'evt_dup' })).status).toBe(200);
    const asked = gateway.fetchCalls;
    expect((await sendWebhook(event, { id: 'evt_dup' })).status).toBe(200);

    expect(gateway.fetchCalls).toBe(asked);
    expect(await prisma.paymentWebhookEvent.count()).toBe(1);
    expect((await historyOf(placed.order.id)).filter((h) => h.toStatus === 'PAID')).toHaveLength(1);
  });

  it('processes an event again when the first attempt failed', async () => {
    const placed = await placeOrder();
    const payment = gateway.pay(await startOk(placed));
    const event = paymentEvent('payment.captured', payment);

    gateway.down = true;
    const first = await sendWebhook(event, { id: 'evt_retry' });
    expect(first.status).toBe(502);
    expect(await prisma.paymentWebhookEvent.findFirstOrThrow()).toMatchObject({ status: 'FAILED' });

    gateway.down = false;
    expect((await sendWebhook(event, { id: 'evt_retry' })).status).toBe(200);
    expect(await prisma.paymentWebhookEvent.count()).toBe(1);
    expect(await prisma.paymentWebhookEvent.findFirstOrThrow()).toMatchObject({ status: 'PROCESSED', error: null });
    expect((await orderRow(placed.order.id)).status).toBe('PAID');
  });

  it('records a failure, and lets the same order be paid after a retry inside the checkout', async () => {
    const placed = await placeOrder();
    const gatewayOrderId = await startOk(placed);
    const failed = gateway.pay(gatewayOrderId, { status: 'failed', error: { code: 'BAD_REQUEST_ERROR', description: 'Insufficient balance' } });

    await sendWebhook(paymentEvent('payment.failed', failed));
    expect((await orderRow(placed.order.id)).status).toBe('PAYMENT_FAILED');
    expect(await prisma.payment.findUniqueOrThrow({ where: { gatewayOrderId } })).toMatchObject({ status: 'FAILED', failureReason: 'Insufficient balance' });

    // UPI apps let the customer retry on the same gateway order, so a capture can follow a failure.
    const retried = gateway.pay(gatewayOrderId);
    await sendWebhook(paymentEvent('payment.captured', retried));
    expect((await orderRow(placed.order.id)).status).toBe('PAID');
    expect(await prisma.payment.findUniqueOrThrow({ where: { gatewayOrderId } })).toMatchObject({ status: 'CAPTURED', gatewayPaymentId: retried.id, failureCode: null });
  });

  it('ignores a failure message that arrives after the payment was captured', async () => {
    const placed = await placeOrder();
    const gatewayOrderId = await startOk(placed);
    const paid = gateway.pay(gatewayOrderId);
    await sendWebhook(paymentEvent('payment.captured', paid));
    const failed = gateway.pay(gatewayOrderId, { status: 'failed' });

    expect((await sendWebhook(paymentEvent('payment.failed', failed))).status).toBe(200);

    expect((await orderRow(placed.order.id)).status).toBe('PAID');
    expect((await prisma.payment.findUniqueOrThrow({ where: { gatewayOrderId } })).status).toBe('CAPTURED');
  });

  it('accepts but ignores other events, unknown orders and unknown refunds', async () => {
    expect((await sendWebhook({ event: 'payment.downtime.started', payload: {} }, { id: 'evt_other' })).status).toBe(200);

    gateway.orders.set('order_elsewhere', { id: 'order_elsewhere', amountPaise: 100, currency: 'INR', receipt: 'x' });
    const foreign = gateway.pay('order_elsewhere');
    expect((await sendWebhook(paymentEvent('payment.captured', foreign), { id: 'evt_foreign' })).status).toBe(200);

    const refund = refundEvent('refund.processed', { id: 'rfnd_nobody', payment_id: 'pay_nobody', amount: 100, status: 'processed' });
    expect((await sendWebhook(refund, { id: 'evt_refund' })).status).toBe(200);

    const stored = await prisma.paymentWebhookEvent.findMany({ orderBy: { receivedAt: 'asc' } });
    expect(stored.map((e) => e.status)).toEqual(['IGNORED', 'IGNORED', 'IGNORED']);
  });

  it('checks the signature over the exact bytes it received', async () => {
    const body = '{ "event" :  "payment.downtime.started",\n  "payload": {} }';
    const res = await sendWebhook({}, { body, id: 'evt_raw' });
    expect(res.status).toBe(200);
    expect(await prisma.paymentWebhookEvent.count()).toBe(1);
  });

  it('refuses a body that is not JSON and a missing event id', async () => {
    const notJson = await sendWebhook({}, { body: 'not json at all' });
    expect(notJson.status).toBe(400);

    const raw = JSON.stringify({ event: 'payment.downtime.started' });
    const signature = createHmac('sha256', WEBHOOK_SECRET).update(raw).digest('hex');
    const noId = await request(app).post('/api/webhooks/razorpay').set('Content-Type', 'application/json').set('X-Razorpay-Signature', signature).send(raw);
    expect(noId.status).toBe(400);
    expect(await prisma.paymentWebhookEvent.count()).toBe(0);
  });
});

describe('a payment that arrives after the order expired', () => {
  async function expiredAndPaid(opts: { stock: number }) {
    const placed = await placeOrder({ stock: opts.stock, qty: 1 });
    const gatewayOrderId = await startOk(placed);
    await expireNow(placed.order.id);
    expect(await expireUnpaidOrders()).toMatchObject({ cancelled: 1 });
    const payment = gateway.pay(gatewayOrderId);
    return { placed, gatewayOrderId, payment };
  }

  it('takes the stock again and confirms the order when it is still available', async () => {
    const { placed, payment } = await expiredAndPaid({ stock: 1 });
    expect(await stockOf(placed.variantId)).toBe(1);

    expect((await sendWebhook(paymentEvent('payment.captured', payment))).status).toBe(200);

    const order = await orderRow(placed.order.id);
    expect(order).toMatchObject({ status: 'PAID', paymentStatus: 'PAID', cancelledAt: null, cancellationReason: null });
    expect(await stockOf(placed.variantId)).toBe(0);
    const ledger = await prisma.inventoryTransaction.findMany({ where: { orderId: placed.order.id }, orderBy: { createdAt: 'asc' } });
    expect(ledger.map((l) => `${l.reason}:${l.quantityChange}`)).toEqual(['RESERVED:-1', 'RELEASED:1', 'RESERVED:-1']);
    expect((await historyOf(placed.order.id)).at(-1)).toMatchObject({ fromStatus: 'CANCELLED', toStatus: 'PAID' });
    expect(gateway.refunds).toHaveLength(0);
  });

  it('refunds automatically when the items sold out in the meantime', async () => {
    const { placed, payment } = await expiredAndPaid({ stock: 1 });
    await prisma.productVariant.update({ where: { id: placed.variantId }, data: { stockQuantity: 0 } });

    expect((await sendWebhook(paymentEvent('payment.captured', payment))).status).toBe(200);

    const refund = await prisma.refund.findFirstOrThrow();
    expect(refund.status).toBe('PROCESSED');
    expect(refund.amount.toFixed(2)).toBe('340.00');
    expect(gateway.refunds).toEqual([expect.objectContaining({ paymentId: payment.id, amountPaise: 34000, idempotencyKey: `refund-${refund.id}` })]);
    expect(await orderRow(placed.order.id)).toMatchObject({ status: 'REFUNDED', paymentStatus: 'REFUNDED' });
    expect(await stockOf(placed.variantId)).toBe(0);
  });

  it('waits for the refund webhook when the refund is still pending', async () => {
    gateway.refundStatus = 'pending';
    const { placed, payment } = await expiredAndPaid({ stock: 1 });
    await prisma.productVariant.update({ where: { id: placed.variantId }, data: { stockQuantity: 0 } });
    await sendWebhook(paymentEvent('payment.captured', payment));

    const pending = await prisma.refund.findFirstOrThrow();
    expect(pending.status).toBe('PENDING');
    expect(pending.gatewayRefundId).toMatch(/^rfnd_fake/);
    expect(await orderRow(placed.order.id)).toMatchObject({ status: 'REFUND_PENDING', paymentStatus: 'PAID' });

    const processed = refundEvent('refund.processed', { id: pending.gatewayRefundId!, payment_id: payment.id, amount: 34000, status: 'processed' });
    expect((await sendWebhook(processed)).status).toBe(200);

    expect(await prisma.refund.findUniqueOrThrow({ where: { id: pending.id } })).toMatchObject({ status: 'PROCESSED' });
    expect(await orderRow(placed.order.id)).toMatchObject({ status: 'REFUNDED', paymentStatus: 'REFUNDED' });
    expect((await historyOf(placed.order.id)).at(-1)).toMatchObject({ fromStatus: 'REFUND_PENDING', toStatus: 'REFUNDED' });
  });

  it('keeps the refund and sends it later when the gateway refuses it now', async () => {
    gateway.failRefunds = true;
    const { placed, payment } = await expiredAndPaid({ stock: 1 });
    await prisma.productVariant.update({ where: { id: placed.variantId }, data: { stockQuantity: 0 } });

    expect((await sendWebhook(paymentEvent('payment.captured', payment))).status).toBe(200);

    const stuck = await prisma.refund.findFirstOrThrow();
    expect(stuck).toMatchObject({ status: 'PENDING', gatewayRefundId: null });
    expect((await orderRow(placed.order.id)).status).toBe('REFUND_PENDING');

    gateway.failRefunds = false;
    await retryPendingRefunds();
    expect((await prisma.refund.findUniqueOrThrow({ where: { id: stuck.id } })).status).toBe('PENDING');

    await prisma.refund.update({ where: { id: stuck.id }, data: { createdAt: new Date(Date.now() - 5 * 60_000) } });
    await retryPendingRefunds();

    expect(await prisma.refund.findUniqueOrThrow({ where: { id: stuck.id } })).toMatchObject({ status: 'PROCESSED' });
    expect((await orderRow(placed.order.id)).status).toBe('REFUNDED');
    expect(gateway.refunds).toHaveLength(1);
  });
});

describe('expiring unpaid orders', () => {
  it('cancels an order that ran out of time and gives its stock back', async () => {
    const placed = await placeOrder({ stock: 10, qty: 3 });
    expect(await stockOf(placed.variantId)).toBe(7);
    await expireNow(placed.order.id);

    expect(await expireUnpaidOrders()).toEqual({ checked: 1, cancelled: 1, paid: 0, skipped: 0 });

    expect(await orderRow(placed.order.id)).toMatchObject({ status: 'CANCELLED', cancellationReason: 'Payment was not completed in time' });
    expect((await orderRow(placed.order.id)).cancelledAt).not.toBeNull();
    expect(await stockOf(placed.variantId)).toBe(10);
    const ledger = await prisma.inventoryTransaction.findMany({ where: { orderId: placed.order.id }, orderBy: { createdAt: 'asc' } });
    expect(ledger.map((l) => `${l.reason}:${l.quantityChange}:${l.stockAfter}`)).toEqual(['RESERVED:-3:7', 'RELEASED:3:10']);
    expect((await historyOf(placed.order.id)).at(-1)).toMatchObject({ fromStatus: 'PENDING_PAYMENT', toStatus: 'CANCELLED', changedById: null });

    expect(await expireUnpaidOrders()).toMatchObject({ checked: 0 });
    expect(await stockOf(placed.variantId)).toBe(10);
  });

  it('leaves orders that still have time and orders that are paid', async () => {
    const waiting = await placeOrder();
    const paid = await placeOrder();
    await prisma.order.update({ where: { id: paid.order.id }, data: { status: 'PAID', expiresAt: PAST() } });

    expect(await expireUnpaidOrders()).toMatchObject({ checked: 0 });
    expect((await orderRow(waiting.order.id)).status).toBe('PENDING_PAYMENT');
    expect((await orderRow(paid.order.id)).status).toBe('PAID');
  });

  it('has nothing to release for made-to-order items', async () => {
    const placed = await placeOrder({ track: false, qty: 2 });
    await expireNow(placed.order.id);
    expect(await expireUnpaidOrders()).toMatchObject({ cancelled: 1 });
    expect(await prisma.inventoryTransaction.count()).toBe(0);
  });

  it('asks Razorpay first and confirms a payment whose webhook never arrived', async () => {
    const placed = await placeOrder({ stock: 10, qty: 1 });
    const gatewayOrderId = await startOk(placed);
    gateway.pay(gatewayOrderId);
    await expireNow(placed.order.id);

    expect(await expireUnpaidOrders()).toMatchObject({ cancelled: 0, paid: 1 });

    expect((await orderRow(placed.order.id)).status).toBe('PAID');
    expect(await stockOf(placed.variantId)).toBe(9);
  });

  it('captures a payment that was only authorised, instead of cancelling', async () => {
    const placed = await placeOrder();
    const gatewayOrderId = await startOk(placed);
    const payment = gateway.pay(gatewayOrderId, { status: 'authorized' });
    await expireNow(placed.order.id);

    expect(await expireUnpaidOrders()).toMatchObject({ paid: 1 });
    expect(gateway.captureCalls).toEqual([payment.id]);
    expect((await orderRow(placed.order.id)).status).toBe('PAID');
  });

  it('cancels when every attempt failed', async () => {
    const placed = await placeOrder();
    gateway.pay(await startOk(placed), { status: 'failed' });
    await expireNow(placed.order.id);

    expect(await expireUnpaidOrders()).toMatchObject({ cancelled: 1 });
    expect((await orderRow(placed.order.id)).status).toBe('CANCELLED');
  });

  it('does not cancel while Razorpay cannot be asked, and tries again next time', async () => {
    const placed = await placeOrder();
    await startOk(placed);
    await expireNow(placed.order.id);

    gateway.down = true;
    expect(await expireUnpaidOrders()).toMatchObject({ cancelled: 0, skipped: 1 });
    expect((await orderRow(placed.order.id)).status).toBe('PENDING_PAYMENT');

    gateway.down = false;
    expect(await expireUnpaidOrders()).toMatchObject({ cancelled: 1 });
  });

  it('does not cancel an order with a payment attempt when payments are switched off', async () => {
    const withAttempt = await placeOrder();
    await startOk(withAttempt);
    const untouched = await placeOrder();
    await expireNow(withAttempt.order.id);
    await expireNow(untouched.order.id);

    setPaymentGateway(null);
    expect(await expireUnpaidOrders()).toMatchObject({ cancelled: 1, skipped: 1 });
    expect((await orderRow(withAttempt.order.id)).status).toBe('PENDING_PAYMENT');
    expect((await orderRow(untouched.order.id)).status).toBe('CANCELLED');
  });
});
