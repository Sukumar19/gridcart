import { z } from 'zod';
import { env } from '../config/env';
import type { OrderStatus, Prisma } from '../generated/prisma/client';
import { prisma } from '../lib/prisma';
import { GatewayError, getGateway, parseGatewayPayment, verifyCheckoutSignature, type GatewayPayment } from '../lib/razorpay';
import { HttpError } from '../utils/http-error';
import { logError } from '../utils/log';
import { toPaise } from '../utils/money';
import { releaseHeldStock, reserveReleasedStockAgain } from './order-inventory';
import { findViewableOrder, formatOrderNumber, getOrder, lockOrder, type Viewer } from './order.service';
import { applyRefundEvent, sendRefund } from './refund.service';

type Db = Prisma.TransactionClient;

export type SettleOutcome = 'PAID' | 'ALREADY_PAID' | 'LATE_PAID' | 'LATE_REFUND' | 'AMOUNT_MISMATCH' | 'FAILED' | 'PENDING' | 'UNKNOWN';

const gatewayFailure = (err: unknown) => {
  if (err instanceof HttpError) return err;
  if (env.NODE_ENV !== 'test') console.error('Payment service error', err instanceof Error ? err.message : err);
  return new HttpError(502, 'PAYMENT_GATEWAY_ERROR', 'We could not reach the payment service. Please try again in a moment.');
};

// What we keep of the gateway's answer: enough to investigate a payment, never card details.
const snapshot = (p: GatewayPayment) => ({
  id: p.id,
  status: p.status,
  method: p.method,
  amount: p.amount,
  currency: p.currency,
  errorCode: p.errorCode,
  errorDescription: p.errorDescription,
});

// ------------------------------------------------------------ paying

// Gives the browser what Razorpay Checkout needs. The same open attempt is reused, so a double click makes one gateway order.
export async function startPayment(orderId: string, viewer: Viewer) {
  const gateway = getGateway();
  await findViewableOrder(orderId, viewer);

  return prisma.$transaction(
    async (tx) => {
      await lockOrder(tx, orderId);
      const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });

      if (order.status !== 'PENDING_PAYMENT' && order.status !== 'PAYMENT_FAILED') {
        const paid = order.status !== 'CANCELLED';
        throw new HttpError(409, 'ORDER_NOT_PAYABLE', paid ? 'This order is already paid' : 'This order was cancelled and can no longer be paid');
      }
      if (order.expiresAt && order.expiresAt.getTime() <= Date.now()) {
        throw new HttpError(409, 'ORDER_EXPIRED', 'This order was not paid in time. Please place it again.');
      }

      const open = await tx.payment.findFirst({ where: { orderId, status: 'CREATED' }, orderBy: { createdAt: 'desc' } });
      let attempt = open && open.amount.equals(order.totalAmount) ? open : null;

      if (!attempt) {
        let created: { id: string };
        try {
          // Razorpay treats a receipt as unique, so every attempt gets its own suffix.
          created = await gateway.createOrder({
            amountPaise: toPaise(order.totalAmount),
            currency: order.currency,
            receipt: `${formatOrderNumber(order.orderNumber)}-${Math.random().toString(36).slice(2, 8)}`,
            notes: { order_id: order.id, order_number: formatOrderNumber(order.orderNumber) },
          });
        } catch (err) {
          throw gatewayFailure(err);
        }
        attempt = await tx.payment.create({ data: { orderId, gatewayOrderId: created.id, amount: order.totalAmount, currency: order.currency } });
      }

      // The customer is trying again after a failed attempt.
      if (order.status === 'PAYMENT_FAILED') {
        await tx.order.update({ where: { id: orderId }, data: { status: 'PENDING_PAYMENT' } });
        await tx.orderStatusHistory.create({
          data: { orderId, fromStatus: 'PAYMENT_FAILED', toStatus: 'PENDING_PAYMENT', changedById: null, note: 'Customer tried to pay again' },
        });
      }

      return {
        payment: {
          keyId: env.RAZORPAY_KEY_ID ?? '',
          gatewayOrderId: attempt.gatewayOrderId,
          amount: toPaise(order.totalAmount),
          currency: order.currency,
          prefill: { email: order.customerEmail, contact: order.customerPhone },
        },
      };
    },
    { timeout: 30_000, maxWait: 5_000 },
  );
}

export interface VerifyInput {
  gatewayOrderId: string;
  gatewayPaymentId: string;
  signature: string;
}

// The browser says "paid". The signature proves Razorpay said so, and the gateway is asked for the real state anyway.
export async function verifyPayment(orderId: string, viewer: Viewer, input: VerifyInput) {
  const order = await findViewableOrder(orderId, viewer);
  const attempt = await prisma.payment.findUnique({ where: { gatewayOrderId: input.gatewayOrderId } });
  if (!attempt || attempt.orderId !== order.id) throw new HttpError(400, 'INVALID_PAYMENT', 'This payment does not belong to this order');
  if (!verifyCheckoutSignature(attempt.gatewayOrderId, input.gatewayPaymentId, input.signature)) {
    throw new HttpError(400, 'INVALID_SIGNATURE', 'The payment could not be verified');
  }

  try {
    await settlePayment(input.gatewayPaymentId);
  } catch (err) {
    throw gatewayFailure(err);
  }
  return { order: await getOrder(orderId, viewer) };
}

// ------------------------------------------------------------ settling

// The one place that decides what a payment means. Verify, webhooks and the expiry job all end up here.
export async function settlePayment(paymentId: string): Promise<{ outcome: SettleOutcome }> {
  const gateway = getGateway();
  let payment = await gateway.fetchPayment(paymentId);

  // Unless the dashboard captures automatically, an authorised payment is only money on hold.
  if (payment.status === 'authorized') {
    try {
      payment = await gateway.capturePayment(payment.id, payment.amount, payment.currency);
    } catch {
      payment = await gateway.fetchPayment(paymentId);
    }
  }

  if (payment.status === 'captured') return confirmCaptured(payment);
  if (payment.status === 'failed') return recordFailure(payment);
  return { outcome: 'PENDING' };
}

async function markPaid(tx: Db, orderId: string, from: OrderStatus, note: string) {
  await tx.order.update({
    where: { id: orderId },
    data: { status: 'PAID', paymentStatus: 'PAID', paidAt: new Date(), ...(from === 'CANCELLED' && { cancelledAt: null, cancellationReason: null }) },
  });
  await tx.orderStatusHistory.create({ data: { orderId, fromStatus: from, toStatus: 'PAID', changedById: null, note } });
}

async function confirmCaptured(payment: GatewayPayment): Promise<{ outcome: SettleOutcome }> {
  const attempt = payment.orderId ? await prisma.payment.findUnique({ where: { gatewayOrderId: payment.orderId } }) : null;
  // Money for an order this shop did not create (the account may be shared): not ours to touch.
  if (!attempt) return { outcome: 'UNKNOWN' };

  const result = await prisma.$transaction(
    async (tx): Promise<{ outcome: SettleOutcome; refundId?: string }> => {
      await lockOrder(tx, attempt.orderId);
      const order = await tx.order.findUniqueOrThrow({ where: { id: attempt.orderId } });
      const expected = toPaise(attempt.amount);
      const mismatch = payment.amount !== expected || payment.currency !== attempt.currency;

      await tx.payment.update({
        where: { id: attempt.id },
        data: {
          gatewayPaymentId: payment.id,
          status: 'CAPTURED',
          method: payment.method?.slice(0, 30) ?? null,
          verifiedAt: new Date(),
          failureCode: mismatch ? 'AMOUNT_MISMATCH' : null,
          failureReason: mismatch ? `Expected ${expected} ${attempt.currency}, captured ${payment.amount} ${payment.currency}`.slice(0, 500) : null,
          gatewayPayload: snapshot(payment),
        },
      });

      // The amount is checked before anything is confirmed (DATABASE.md 9.2 step 4).
      if (mismatch) {
        await tx.order.update({
          where: { id: order.id },
          data: { adminNote: `Payment ${payment.id} does not match the order total. Check it in the Razorpay dashboard before shipping.` },
        });
        return { outcome: 'AMOUNT_MISMATCH' };
      }

      if (order.status === 'PENDING_PAYMENT' || order.status === 'PAYMENT_FAILED') {
        await markPaid(tx, order.id, order.status, 'Payment confirmed');
        return { outcome: 'PAID' };
      }

      if (order.status === 'CANCELLED') {
        const number = formatOrderNumber(order.orderNumber);
        if (await reserveReleasedStockAgain(tx, order.id, `Paid after the hold on ${number} ended`)) {
          await markPaid(tx, order.id, order.status, 'Payment arrived after the order expired; the stock was still available');
          return { outcome: 'LATE_PAID' };
        }
        // Too late and sold out: give the money back automatically.
        const refund = await tx.refund.create({
          data: { paymentId: attempt.id, amount: attempt.amount, reason: 'Paid after the order expired and the items sold out' },
        });
        await tx.order.update({ where: { id: order.id }, data: { status: 'REFUND_PENDING', paymentStatus: 'PAID', paidAt: new Date() } });
        await tx.orderStatusHistory.create({
          data: { orderId: order.id, fromStatus: 'CANCELLED', toStatus: 'REFUND_PENDING', changedById: null, note: 'Paid after the order expired and the items sold out; refund started' },
        });
        return { outcome: 'LATE_REFUND', refundId: refund.id };
      }

      // Already paid (a repeated message) or further along.
      return { outcome: 'ALREADY_PAID' };
    },
    { timeout: 20_000, maxWait: 5_000 },
  );

  if (result.refundId) {
    try {
      await sendRefund(result.refundId);
    } catch (err) {
      // Stays PENDING; the scheduled job tries again.
      logError('Refund could not be sent yet', err);
    }
  }
  return { outcome: result.outcome };
}

async function recordFailure(payment: GatewayPayment): Promise<{ outcome: SettleOutcome }> {
  const attempt = payment.orderId ? await prisma.payment.findUnique({ where: { gatewayOrderId: payment.orderId } }) : null;
  if (!attempt) return { outcome: 'UNKNOWN' };

  return prisma.$transaction(async (tx) => {
    await lockOrder(tx, attempt.orderId);
    // A failure message can arrive after the same payment was retried and captured; the money wins.
    const current = await tx.payment.findUniqueOrThrow({ where: { id: attempt.id } });
    if (current.status === 'CAPTURED') return { outcome: 'ALREADY_PAID' as const };

    await tx.payment.update({
      where: { id: attempt.id },
      data: {
        gatewayPaymentId: payment.id,
        status: 'FAILED',
        method: payment.method?.slice(0, 30) ?? null,
        failureCode: payment.errorCode?.slice(0, 100) ?? null,
        failureReason: payment.errorDescription?.slice(0, 500) ?? null,
        gatewayPayload: snapshot(payment),
      },
    });

    const order = await tx.order.findUniqueOrThrow({ where: { id: attempt.orderId } });
    if (order.status === 'PENDING_PAYMENT') {
      await tx.order.update({ where: { id: order.id }, data: { status: 'PAYMENT_FAILED' } });
      await tx.orderStatusHistory.create({
        data: { orderId: order.id, fromStatus: 'PENDING_PAYMENT', toStatus: 'PAYMENT_FAILED', changedById: null, note: 'Payment attempt failed' },
      });
    }
    return { outcome: 'FAILED' as const };
  });
}

// ------------------------------------------------------------ cancelling and expiry

// Only for orders that never took money. Returns false when the order has already moved on.
export async function cancelUnpaidOrder(orderId: string, reason: string, changedById: string | null = null): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order || (order.status !== 'PENDING_PAYMENT' && order.status !== 'PAYMENT_FAILED')) return false;

    await tx.order.update({ where: { id: orderId }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancellationReason: reason.slice(0, 500) } });
    await tx.orderStatusHistory.create({ data: { orderId, fromStatus: order.status, toStatus: 'CANCELLED', changedById, note: reason } });
    await releaseHeldStock(tx, orderId, `Released: ${reason}`);
    return true;
  });
}

// ------------------------------------------------------------ webhooks

const eventSchema = z.looseObject({
  event: z.string().max(100),
  payload: z.looseObject({ payment: z.looseObject({ entity: z.unknown() }).optional(), refund: z.looseObject({ entity: z.unknown() }).optional() }).optional(),
});

const refundEntity = z.looseObject({ id: z.string(), payment_id: z.string(), amount: z.number().int(), status: z.string() });

type Dispatch = 'PROCESSED' | 'IGNORED';

async function dispatchEvent(raw: unknown): Promise<Dispatch> {
  const event = eventSchema.safeParse(raw);
  if (!event.success) return 'IGNORED';
  const { payload } = event.data;

  switch (event.data.event) {
    case 'payment.authorized':
    case 'payment.captured':
    case 'order.paid': {
      const payment = parseGatewayPayment(payload?.payment?.entity);
      if (!payment) return 'IGNORED';
      // The live state is fetched instead of trusting the snapshot in the message, which may be out of order.
      const { outcome } = await settlePayment(payment.id);
      return outcome === 'UNKNOWN' ? 'IGNORED' : 'PROCESSED';
    }
    case 'payment.failed': {
      const payment = parseGatewayPayment(payload?.payment?.entity);
      if (!payment) return 'IGNORED';
      return (await recordFailure(payment)).outcome === 'UNKNOWN' ? 'IGNORED' : 'PROCESSED';
    }
    case 'refund.processed':
    case 'refund.failed': {
      const refund = refundEntity.safeParse(payload?.refund?.entity);
      if (!refund.success) return 'IGNORED';
      return (await applyRefundEvent(refund.data)) ? 'PROCESSED' : 'IGNORED';
    }
    default:
      return 'IGNORED';
  }
}

// Razorpay may deliver an event more than once; the unique event id makes sure it is handled once.
export async function receiveWebhookEvent(eventId: string, raw: unknown): Promise<{ duplicate: boolean }> {
  const eventType = typeof (raw as { event?: unknown })?.event === 'string' ? (raw as { event: string }).event.slice(0, 100) : 'unknown';

  let record = await prisma.paymentWebhookEvent
    .create({ data: { provider: 'RAZORPAY', eventId, eventType, payload: raw as Prisma.InputJsonValue } })
    .catch(async (err: { code?: string }) => {
      if (err.code !== 'P2002') throw err;
      return prisma.paymentWebhookEvent.findUniqueOrThrow({ where: { provider_eventId: { provider: 'RAZORPAY', eventId } } });
    });

  // Done before: acknowledge without doing it again. Received or failed before: the first attempt did not finish, so try again.
  if (record.status === 'PROCESSED' || record.status === 'IGNORED') return { duplicate: true };

  try {
    const status = await dispatchEvent(raw);
    record = await prisma.paymentWebhookEvent.update({ where: { id: record.id }, data: { status, processedAt: new Date(), error: null } });
  } catch (err) {
    await prisma.paymentWebhookEvent.update({ where: { id: record.id }, data: { status: 'FAILED', error: (err instanceof Error ? err.message : String(err)).slice(0, 1000) } });
    // A non-2xx answer makes Razorpay deliver the event again later.
    throw err instanceof GatewayError ? gatewayFailure(err) : err;
  }
  return { duplicate: false };
}
