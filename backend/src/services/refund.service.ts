import { prisma } from '../lib/prisma';
import { getGateway, getGatewayIfConfigured } from '../lib/razorpay';
import { logError } from '../utils/log';
import { toPaise } from '../utils/money';
import { lockOrder } from './order.service';

const MAP_STATUS = { processed: 'PROCESSED', failed: 'FAILED' } as const;

// Once refunds add up to the payment, the order and its payment status follow (DATABASE.md 9.5).
export async function finalizeRefund(refundId: string) {
  await prisma.$transaction(async (tx) => {
    const refund = await tx.refund.findUnique({ where: { id: refundId }, include: { payment: true } });
    if (!refund || refund.status !== 'PROCESSED') return;

    await lockOrder(tx, refund.payment.orderId);
    const order = await tx.order.findUniqueOrThrow({ where: { id: refund.payment.orderId } });
    const processed = await tx.refund.aggregate({ where: { paymentId: refund.paymentId, status: 'PROCESSED' }, _sum: { amount: true } });
    const refunded = processed._sum.amount;

    if (refunded && refunded.greaterThanOrEqualTo(refund.payment.amount)) {
      if (order.paymentStatus === 'REFUNDED') return;
      await tx.order.update({
        where: { id: order.id },
        data: { paymentStatus: 'REFUNDED', ...(order.status === 'REFUND_PENDING' && { status: 'REFUNDED' as const }) },
      });
      if (order.status === 'REFUND_PENDING') {
        await tx.orderStatusHistory.create({ data: { orderId: order.id, fromStatus: 'REFUND_PENDING', toStatus: 'REFUNDED', changedById: null, note: 'Refund processed' } });
      }
    } else if (order.paymentStatus === 'PAID') {
      await tx.order.update({ where: { id: order.id }, data: { paymentStatus: 'PARTIALLY_REFUNDED' } });
    }
  });
}

// Called after the database change is committed. If the gateway is unreachable the refund stays PENDING and the job retries it.
export async function sendRefund(refundId: string) {
  const refund = await prisma.refund.findUnique({ where: { id: refundId }, include: { payment: true } });
  if (!refund || refund.status !== 'PENDING' || refund.gatewayRefundId || !refund.payment.gatewayPaymentId) return;

  const result = await getGateway().refundPayment(refund.payment.gatewayPaymentId, {
    amountPaise: toPaise(refund.amount),
    idempotencyKey: `refund-${refund.id}`,
    notes: { refund_id: refund.id },
  });

  const status = MAP_STATUS[result.status as keyof typeof MAP_STATUS] ?? 'PENDING';
  // A webhook may have recorded the same refund a moment earlier; then there is nothing left to do here.
  const { count } = await prisma.refund.updateMany({
    where: { id: refund.id, gatewayRefundId: null },
    data: { gatewayRefundId: result.id, status, processedAt: status === 'PROCESSED' ? new Date() : null },
  });
  if (count > 0 && status === 'PROCESSED') await finalizeRefund(refund.id);
}

export async function retryPendingRefunds() {
  const stuck = await prisma.refund.findMany({
    where: { status: 'PENDING', gatewayRefundId: null, createdAt: { lt: new Date(Date.now() - 60_000) } },
    select: { id: true },
    take: 20,
  });
  for (const { id } of stuck) {
    try {
      await sendRefund(id);
    } catch (err) {
      logError(`Refund ${id} could not be sent yet`, err);
    }
  }
}

// A refund whose webhook has not arrived (none can reach a local machine) is settled by asking Razorpay directly.
export async function reconcilePendingRefunds() {
  const gateway = getGatewayIfConfigured();
  if (!gateway) return;

  const open = await prisma.refund.findMany({
    where: { status: 'PENDING', gatewayRefundId: { not: null } },
    orderBy: { createdAt: 'asc' },
    select: { id: true, gatewayRefundId: true },
    take: 50,
  });
  for (const { id, gatewayRefundId } of open) {
    try {
      const live = await gateway.fetchRefund(gatewayRefundId!);
      await applyRefundEvent({ id: live.id, payment_id: live.paymentId, amount: live.amount, status: live.status });
    } catch (err) {
      logError(`Refund ${id} could not be checked yet`, err);
    }
  }
}

// refund.processed and refund.failed from Razorpay. Returns false when the refund is not one of ours.
export async function applyRefundEvent(entity: { id: string; payment_id: string; amount: number; status: string }): Promise<boolean> {
  let refund = await prisma.refund.findUnique({ where: { gatewayRefundId: entity.id } });
  if (!refund) {
    // The webhook can beat the answer to our own refund request, so match the refund we have not numbered yet.
    const payment = await prisma.payment.findUnique({ where: { gatewayPaymentId: entity.payment_id } });
    const candidates = payment ? await prisma.refund.findMany({ where: { paymentId: payment.id, gatewayRefundId: null, status: 'PENDING' } }) : [];
    refund = candidates.find((r) => toPaise(r.amount) === entity.amount) ?? null;
  }
  if (!refund) return false;

  if (entity.status === 'processed') {
    await prisma.refund.updateMany({
      where: { id: refund.id, status: { in: ['PENDING', 'FAILED'] } },
      data: { gatewayRefundId: entity.id, status: 'PROCESSED', processedAt: new Date() },
    });
    await finalizeRefund(refund.id);
  } else if (entity.status === 'failed') {
    await prisma.refund.updateMany({ where: { id: refund.id, status: 'PENDING' }, data: { gatewayRefundId: entity.id, status: 'FAILED' } });
  }
  return true;
}
