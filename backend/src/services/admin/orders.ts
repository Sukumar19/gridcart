import { Prisma, type OrderStatus, type PaymentStatus } from '../../generated/prisma/client';
import { prisma } from '../../lib/prisma';
import { publicUrl } from '../../lib/storage';
import { startOfIstDay, startOfNextIstDay } from '../../utils/dates';
import { HttpError } from '../../utils/http-error';
import { logError } from '../../utils/log';
import { money } from '../../utils/money';
import type { OrderAdvanceInput, OrderListQuery } from '../../validators/admin.validators';
import { releaseHeldStock } from '../order-inventory';
import { formatOrderNumber, lockOrder, orderDto, orderInclude, type ShippingAddress } from '../order.service';
import { cancelUnpaidOrder } from '../payment.service';
import { sendRefund } from '../refund.service';
import { notFound } from './shared';

// ------------------------------------------------------------ the state machine (DATABASE.md section 10)

// Fulfilment moves one step at a time; nothing can be skipped.
const NEXT_STATUS = { PAID: 'CONFIRMED', CONFIRMED: 'PACKED', PACKED: 'SHIPPED', SHIPPED: 'DELIVERED' } as const;
type Advanceable = keyof typeof NEXT_STATUS;

const NEXT_LABEL = { CONFIRMED: 'Confirm order', PACKED: 'Mark packed', SHIPPED: 'Mark shipped', DELIVERED: 'Mark delivered' } as const;

// Paid, but nothing has left the workshop yet: cancelling gives the stock back.
const BEFORE_SHIPPING: OrderStatus[] = ['PAID', 'CONFIRMED', 'PACKED'];
// The customer's money is with us in all of these.
const MONEY_HELD: OrderStatus[] = [...BEFORE_SHIPPING, 'SHIPPED', 'DELIVERED', 'REFUND_PENDING'];
const UNPAID: OrderStatus[] = ['PENDING_PAYMENT', 'PAYMENT_FAILED'];

const nextStatusOf = (status: OrderStatus) => (status in NEXT_STATUS ? NEXT_STATUS[status as Advanceable] : null);

const stateChanged = (status: OrderStatus) =>
  new HttpError(409, 'ORDER_STATE_CHANGED', 'This order has changed since you opened it. Refresh the page and try again.', { status });

const isPaid = (status: PaymentStatus) => status === 'PAID' || status === 'PARTIALLY_REFUNDED';

// ------------------------------------------------------------ list

const TAB_STATUSES: Record<Exclude<OrderListQuery['tab'], 'all'>, OrderStatus[]> = {
  action: ['PAID', 'CONFIRMED', 'PACKED'],
  shipped: ['SHIPPED'],
  delivered: ['DELIVERED'],
  cancelled: ['CANCELLED', 'REFUND_PENDING', 'REFUNDED'],
};

// Order number ("GC-1001", "#1001", "1001"), email or phone number.
function searchWhere(q: string): Prisma.OrderWhereInput {
  const digits = q.replace(/\D/g, '');
  const looksLikeNumber = /^(gc)?[-\s#]*\d{1,9}$/i.test(q);
  return {
    OR: [
      ...(looksLikeNumber ? [{ orderNumber: Number(digits) }] : []),
      { customerEmail: { contains: q, mode: 'insensitive' as const } },
      ...(digits.length >= 4 ? [{ customerPhone: { contains: digits } }] : []),
    ],
  };
}

export async function listOrders(query: OrderListQuery) {
  const createdAt =
    query.from || query.to
      ? { ...(query.from && { gte: startOfIstDay(query.from) }), ...(query.to && { lt: startOfNextIstDay(query.to) }) }
      : undefined;
  const where: Prisma.OrderWhereInput = {
    ...(query.tab !== 'all' && { status: { in: TAB_STATUSES[query.tab] } }),
    ...(createdAt && { createdAt }),
    ...(query.q && searchWhere(query.q)),
  };

  const [total, rows, grouped] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: {
        id: true,
        orderNumber: true,
        createdAt: true,
        status: true,
        paymentStatus: true,
        totalAmount: true,
        customerEmail: true,
        customerPhone: true,
        shippingAddress: true,
        userId: true,
        items: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true, productName: true, imageUrl: true, quantity: true } },
      },
    }),
    // Badge numbers for the tabs ignore the search box and dates on purpose: they show the whole workload.
    prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
  ]);

  const countOf = (statuses: OrderStatus[]) => grouped.filter((g) => statuses.includes(g.status)).reduce((sum, g) => sum + g._count._all, 0);

  return {
    items: rows.map((o) => ({
      id: o.id,
      number: formatOrderNumber(o.orderNumber),
      createdAt: o.createdAt,
      status: o.status,
      paymentStatus: o.paymentStatus,
      total: money(o.totalAmount),
      customer: {
        name: (o.shippingAddress as unknown as ShippingAddress).recipientName,
        email: o.customerEmail,
        phone: o.customerPhone,
        isGuest: o.userId === null,
      },
      itemCount: o.items.reduce((sum, i) => sum + i.quantity, 0),
      items: o.items.slice(0, 3).map((i) => ({ id: i.id, name: i.productName, quantity: i.quantity, imageUrl: i.imageUrl ? publicUrl(i.imageUrl) : null })),
    })),
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    counts: {
      action: countOf(TAB_STATUSES.action),
      shipped: countOf(TAB_STATUSES.shipped),
      delivered: countOf(TAB_STATUSES.delivered),
      cancelled: countOf(TAB_STATUSES.cancelled),
      all: countOf([...UNPAID, ...TAB_STATUSES.action, ...TAB_STATUSES.shipped, ...TAB_STATUSES.delivered, ...TAB_STATUSES.cancelled]),
    },
  };
}

// ------------------------------------------------------------ detail

const nameFields = { firstName: true, lastName: true } as const;
const fullName = (u: { firstName: string; lastName: string | null }) => [u.firstName, u.lastName].filter(Boolean).join(' ');

const detailInclude = {
  ...orderInclude,
  user: { select: { id: true, ...nameFields, email: true } },
  payments: {
    orderBy: { createdAt: 'asc' },
    include: { refunds: { orderBy: { createdAt: 'asc' }, include: { initiatedBy: { select: nameFields } } } },
  },
  shipments: { orderBy: { createdAt: 'asc' } },
  statusHistory: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: { changedBy: { select: nameFields } } },
} satisfies Prisma.OrderInclude;

type DetailRow = Prisma.OrderGetPayload<{ include: typeof detailInclude }>;

// What can still be refunded: the captured payment minus refunds that are pending or done (failed ones do not count).
function refundableOf(order: DetailRow): Prisma.Decimal {
  const captured = order.payments.find((p) => p.status === 'CAPTURED');
  if (!captured) return new Prisma.Decimal(0);
  const held = captured.refunds.filter((r) => r.status !== 'FAILED').reduce((sum, r) => sum.plus(r.amount), new Prisma.Decimal(0));
  return captured.amount.minus(held);
}

// Money was captured for an order that is still unpaid: the amount did not match, so a person has to look at it.
const needsReview = (order: Pick<DetailRow, 'status' | 'payments'>) => UNPAID.includes(order.status) && order.payments.some((p) => p.status === 'CAPTURED');

// The server decides which buttons exist, so the page can never offer a move the state machine forbids.
function actionsFor(order: DetailRow, refundable: Prisma.Decimal) {
  const next = nextStatusOf(order.status);
  const paid = isPaid(order.paymentStatus);
  const canCancelUnpaid = UNPAID.includes(order.status) && !needsReview(order);
  const canCancelPaid = BEFORE_SHIPPING.includes(order.status) && paid && refundable.greaterThan(0);
  return {
    next: next ? { to: next, label: NEXT_LABEL[next], needsTracking: next === 'SHIPPED' } : null,
    cancel: canCancelUnpaid ? ('UNPAID' as const) : canCancelPaid ? ('REFUND' as const) : null,
    canRefund: paid && MONEY_HELD.includes(order.status) && refundable.greaterThan(0),
    // A shipped parcel can only be refunded in part; a full refund needs it delivered (and returned) first.
    fullRefundAllowed: order.status !== 'SHIPPED',
    refundable: money(refundable),
  };
}

function detailDto(order: DetailRow) {
  const base = orderDto(order);
  const refundable = refundableOf(order);

  return {
    ...base,
    items: base.items.map((item, i) => ({ ...item, productId: order.items[i]!.productId, variantId: order.items[i]!.variantId })),
    paidAt: order.paidAt,
    cancelledAt: order.cancelledAt,
    cancellationReason: order.cancellationReason,
    adminNote: order.adminNote,
    paymentNeedsReview: needsReview(order),
    customer: order.user ? { id: order.user.id, name: fullName(order.user), email: order.user.email } : null,
    payments: order.payments.map((p) => ({
      id: p.id,
      gatewayOrderId: p.gatewayOrderId,
      gatewayPaymentId: p.gatewayPaymentId,
      status: p.status,
      method: p.method,
      amount: money(p.amount),
      failureReason: p.failureReason,
      createdAt: p.createdAt,
      verifiedAt: p.verifiedAt,
    })),
    refunds: order.payments.flatMap((p) =>
      p.refunds.map((r) => ({
        id: r.id,
        amount: money(r.amount),
        status: r.status,
        reason: r.reason,
        gatewayRefundId: r.gatewayRefundId,
        createdAt: r.createdAt,
        processedAt: r.processedAt,
        initiatedBy: r.initiatedBy ? fullName(r.initiatedBy) : null,
      })),
    ),
    shipments: order.shipments.map((s) => ({
      id: s.id,
      carrier: s.carrier,
      trackingNumber: s.trackingNumber,
      trackingUrl: s.trackingUrl,
      shippedAt: s.shippedAt,
      deliveredAt: s.deliveredAt,
    })),
    history: order.statusHistory.map((h) => ({
      id: h.id,
      from: h.fromStatus,
      to: h.toStatus,
      note: h.note,
      at: h.createdAt,
      // No person means the system or a payment webhook made the change.
      by: h.changedBy ? fullName(h.changedBy) : null,
    })),
    actions: actionsFor(order, refundable),
  };
}

export async function getOrderDetail(orderId: string) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: detailInclude });
  if (!order) throw notFound('Order');
  return { order: detailDto(order) };
}

// ------------------------------------------------------------ moving an order forward

export async function advanceOrder(orderId: string, input: OrderAdvanceInput, adminId: string) {
  await prisma.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order) throw notFound('Order');
    // Two admins pressing the same button, or a stale page, end up here instead of skipping a step.
    if (nextStatusOf(order.status) !== input.to || !isPaid(order.paymentStatus)) throw stateChanged(order.status);

    const now = new Date();
    await tx.order.update({ where: { id: orderId }, data: { status: input.to } });
    await tx.orderStatusHistory.create({ data: { orderId, fromStatus: order.status, toStatus: input.to, changedById: adminId, note: null } });

    if (input.to === 'SHIPPED') {
      await tx.shipment.create({
        data: { orderId, carrier: input.carrier, trackingNumber: input.trackingNumber, trackingUrl: input.trackingUrl ?? null, shippedAt: now },
      });
    } else if (input.to === 'DELIVERED') {
      await tx.shipment.updateMany({ where: { orderId, deliveredAt: null }, data: { deliveredAt: now } });
    }
  });
  return getOrderDetail(orderId);
}

// ------------------------------------------------------------ cancelling and refunding

interface RefundRequest {
  // Leaving the amount out means "everything not refunded yet".
  amount?: string;
  reason: string;
  // A cancellation is a full refund of an order that has not shipped.
  cancel: boolean;
}

async function beginRefund(orderId: string, adminId: string, request: RefundRequest): Promise<string> {
  const refundId = await prisma.$transaction(
    async (tx) => {
      await lockOrder(tx, orderId);
      const order = await tx.order.findUnique({ where: { id: orderId } });
      if (!order) throw notFound('Order');

      if (request.cancel && !BEFORE_SHIPPING.includes(order.status)) {
        throw order.status === 'SHIPPED'
          ? new HttpError(409, 'ORDER_SHIPPED', 'A shipped order cannot be cancelled. Mark it delivered first, then approve the return as a refund.')
          : stateChanged(order.status);
      }
      if (!MONEY_HELD.includes(order.status) || !isPaid(order.paymentStatus)) {
        throw new HttpError(409, 'NOTHING_TO_REFUND', 'There is no payment on this order that can be refunded');
      }

      const payment = await tx.payment.findFirst({ where: { orderId, status: 'CAPTURED' }, orderBy: { createdAt: 'desc' } });
      if (!payment) throw new HttpError(409, 'NOTHING_TO_REFUND', 'There is no captured payment on this order');

      const held = await tx.refund.aggregate({ where: { paymentId: payment.id, status: { in: ['PENDING', 'PROCESSED'] } }, _sum: { amount: true } });
      const remaining = payment.amount.minus(held._sum.amount ?? 0);
      if (remaining.lessThanOrEqualTo(0)) throw new HttpError(409, 'NOTHING_TO_REFUND', 'This payment has already been refunded in full');

      const amount = request.cancel || request.amount === undefined ? remaining : new Prisma.Decimal(request.amount);
      if (amount.lessThanOrEqualTo(0)) throw new HttpError(400, 'INVALID_AMOUNT', 'Enter an amount above zero');
      if (amount.greaterThan(remaining)) throw new HttpError(400, 'REFUND_TOO_LARGE', `You can refund at most ₹${money(remaining)}`);

      const full = amount.equals(remaining);
      if (full && order.status === 'SHIPPED') {
        throw new HttpError(409, 'ORDER_SHIPPED', 'A shipped order can only be refunded in part. Mark it delivered first to refund it fully.');
      }

      // A full refund ends the order: before shipping it is a cancellation, after delivery it is an approved return.
      const cancelled = full && BEFORE_SHIPPING.includes(order.status);
      const returned = full && order.status === 'DELIVERED';
      const toStatus: OrderStatus = cancelled || returned ? 'REFUND_PENDING' : order.status;

      const refund = await tx.refund.create({ data: { paymentId: payment.id, amount, reason: request.reason, initiatedById: adminId } });

      if (toStatus !== order.status) {
        await tx.order.update({
          where: { id: orderId },
          data: { status: toStatus, ...(cancelled && { cancelledAt: new Date(), cancellationReason: request.reason }) },
        });
      }
      const note = cancelled
        ? `Cancelled by admin: ${request.reason}. Refund of ₹${money(amount)} started.`
        : returned
          ? `Return approved: ${request.reason}. Refund of ₹${money(amount)} started.`
          : `Refund of ₹${money(amount)} started: ${request.reason}`;
      await tx.orderStatusHistory.create({ data: { orderId, fromStatus: order.status, toStatus, changedById: adminId, note } });

      // Nothing was made or shipped, so the items go back on sale now rather than when the money arrives.
      if (cancelled) await releaseHeldStock(tx, orderId, `Released: ${formatOrderNumber(order.orderNumber)} cancelled`);

      return refund.id;
    },
    { timeout: 20_000, maxWait: 5_000 },
  );

  // After the commit: if Razorpay cannot be reached the refund stays PENDING and the scheduled job sends it later.
  try {
    await sendRefund(refundId);
  } catch (err) {
    logError(`Refund ${refundId} could not be sent yet`, err);
  }
  return refundId;
}

export async function cancelOrder(orderId: string, reason: string, adminId: string) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { status: true } });
  if (!order) throw notFound('Order');

  if (UNPAID.includes(order.status)) {
    const captured = await prisma.payment.count({ where: { orderId, status: 'CAPTURED' } });
    if (captured > 0) {
      throw new HttpError(409, 'PAYMENT_NEEDS_REVIEW', 'A payment was received for this order but it does not match the order total. Refund it in the Razorpay dashboard first, then cancel the order.');
    }
    // If the customer pays at this very moment the order is no longer unpaid and this reports that it changed.
    if (!(await cancelUnpaidOrder(orderId, `Cancelled by admin: ${reason}`, adminId))) throw stateChanged(order.status);
  } else {
    await beginRefund(orderId, adminId, { cancel: true, reason });
  }
  return getOrderDetail(orderId);
}

export async function refundOrder(orderId: string, input: { amount?: string; reason: string }, adminId: string) {
  await beginRefund(orderId, adminId, { cancel: false, ...input });
  return getOrderDetail(orderId);
}

export async function saveAdminNote(orderId: string, adminNote: string | null) {
  const { count } = await prisma.order.updateMany({ where: { id: orderId }, data: { adminNote } });
  if (count === 0) throw notFound('Order');
  return getOrderDetail(orderId);
}
