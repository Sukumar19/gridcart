import { prisma } from '../lib/prisma';
import { getGatewayIfConfigured } from '../lib/razorpay';
import { logError } from '../utils/log';
import { cancelUnpaidOrder, settlePayment } from './payment.service';

export type ExpiryResult = 'CANCELLED' | 'PAID' | 'SKIPPED';

// An unpaid order that ran out of time is cancelled and its stock released, but only after Razorpay confirms that
// no payment is on its way (DATABASE.md 9.3). If that cannot be checked, the order is left for the next run.
async function expireOne(order: { id: string; payments: { gatewayOrderId: string }[] }): Promise<ExpiryResult> {
  if (order.payments.length > 0) {
    const gateway = getGatewayIfConfigured();
    if (!gateway) return 'SKIPPED';

    for (const attempt of order.payments) {
      const payments = await gateway.fetchOrderPayments(attempt.gatewayOrderId);
      const live = payments.find((p) => p.status === 'captured' || p.status === 'authorized');
      if (live) {
        const { outcome } = await settlePayment(live.id);
        return outcome === 'PENDING' ? 'SKIPPED' : 'PAID';
      }
    }
  }
  return (await cancelUnpaidOrder(order.id, 'Payment was not completed in time')) ? 'CANCELLED' : 'SKIPPED';
}

export async function expireUnpaidOrders(now = new Date(), batchSize = 50) {
  const due = await prisma.order.findMany({
    where: { status: { in: ['PENDING_PAYMENT', 'PAYMENT_FAILED'] }, expiresAt: { lt: now } },
    orderBy: { expiresAt: 'asc' },
    take: batchSize,
    select: { id: true, payments: { select: { gatewayOrderId: true } } },
  });

  const result = { checked: due.length, cancelled: 0, paid: 0, skipped: 0 };
  for (const order of due) {
    try {
      const outcome = await expireOne(order);
      if (outcome === 'CANCELLED') result.cancelled += 1;
      else if (outcome === 'PAID') result.paid += 1;
      else result.skipped += 1;
    } catch (err) {
      // One order that cannot be checked right now must not stop the others.
      result.skipped += 1;
      logError(`Could not expire order ${order.id} yet`, err);
    }
  }
  return result;
}
