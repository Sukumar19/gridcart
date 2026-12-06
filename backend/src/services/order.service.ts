import { Prisma, type User } from '../generated/prisma/client';
import { prisma } from '../lib/prisma';
import { hashToken, newSessionToken } from '../lib/session-token';
import { publicUrl } from '../lib/storage';
import { HttpError } from '../utils/http-error';
import { money } from '../utils/money';
import type { CheckoutInput } from '../validators/order.validators';
import { availabilityOf, itemInclude, photoDto, whereOwner, type CartOwner } from './cart.service';
import { computeTotals, containedTax, lineTotal } from './pricing';
import { getShippingSettings } from './settings.service';

type Db = Prisma.TransactionClient;

// Unpaid orders keep their stock for this long (DATABASE.md 9.1).
export const ORDER_HOLD_MINUTES = 30;
export const MAX_SAVED_ADDRESSES = 10;

export const formatOrderNumber = (n: number) => `GC-${n}`;

export const orderInclude = {
  items: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    include: { designAssets: { orderBy: { createdAt: 'asc' } } },
  },
  statusHistory: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  shipments: { orderBy: { createdAt: 'asc' } },
  payments: { orderBy: { createdAt: 'asc' }, include: { refunds: true } },
} satisfies Prisma.OrderInclude;

export type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

export interface ShippingAddress {
  recipientName: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  postalCode: string;
  country: 'IN';
}

const emptyCart = () => new HttpError(400, 'CART_EMPTY', 'Your cart is empty');

export function orderDto(order: OrderRow) {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    number: formatOrderNumber(order.orderNumber),
    status: order.status,
    paymentStatus: order.paymentStatus,
    createdAt: order.createdAt,
    expiresAt: order.expiresAt,
    contact: { email: order.customerEmail, phone: order.customerPhone },
    shippingAddress: order.shippingAddress as unknown as ShippingAddress,
    customerNote: order.customerNote,
    items: order.items.map((item) => ({
      id: item.id,
      productName: item.productName,
      sku: item.sku,
      color: item.color,
      size: item.size,
      imageUrl: item.imageUrl ? publicUrl(item.imageUrl) : null,
      unitPrice: money(item.unitPrice),
      quantity: item.quantity,
      lineTotal: money(item.lineTotal),
      photos: item.designAssets.map(photoDto),
    })),
    summary: {
      subtotal: money(order.subtotal),
      shipping: money(order.shippingAmount),
      taxIncluded: money(order.taxAmount),
      total: money(order.totalAmount),
      currency: order.currency,
    },
  };
}

const loadOrder = (db: Db | typeof prisma, id: string) => db.order.findUnique({ where: { id }, include: orderInclude });

// What the customer (or a guest with the tracking link) may see of an order's life. No admin names, notes or gateway ids.
export function customerOrderDto(order: OrderRow) {
  const processed = order.payments.flatMap((p) => p.refunds).filter((r) => r.status === 'PROCESSED');
  const pending = order.payments.flatMap((p) => p.refunds).filter((r) => r.status === 'PENDING');
  const sum = (rows: { amount: Prisma.Decimal }[]) => rows.reduce((total, r) => total.plus(r.amount), new Prisma.Decimal(0));

  return {
    ...orderDto(order),
    paidAt: order.paidAt,
    cancelledAt: order.cancelledAt,
    // Failed payment attempts and part-refund notes are not milestones, so they are left out.
    timeline: order.statusHistory
      .filter((h) => h.fromStatus !== h.toStatus && h.toStatus !== 'PAYMENT_FAILED' && !(h.toStatus === 'PENDING_PAYMENT' && h.fromStatus !== null))
      .map((h) => ({ status: h.toStatus, at: h.createdAt })),
    shipments: order.shipments.map((s) => ({ carrier: s.carrier, trackingNumber: s.trackingNumber, trackingUrl: s.trackingUrl, shippedAt: s.shippedAt, deliveredAt: s.deliveredAt })),
    payment: { method: order.payments.find((p) => p.status === 'CAPTURED')?.method ?? null },
    refunds: { processed: money(sum(processed)), pending: money(sum(pending)) },
  };
}

// Customers can keep a few addresses; beyond that the order still goes through but nothing more is saved.
async function saveAddress(tx: Db, userId: string, address: ShippingAddress) {
  const existing = await tx.address.findMany({ where: { userId }, select: { line1: true, postalCode: true, recipientName: true } });
  if (existing.length >= MAX_SAVED_ADDRESSES) return;
  if (existing.some((a) => a.line1 === address.line1 && a.postalCode === address.postalCode && a.recipientName === address.recipientName)) return;
  await tx.address.create({ data: { userId, ...address, isDefault: existing.length === 0 } });
}

export async function placeOrder(owner: CartOwner | null, user: Pick<User, 'id'> | null, input: CheckoutInput) {
  if (!owner) throw emptyCart();

  const shipping = await getShippingSettings();
  // Guests get a secret link token; only its hash is stored, like a session.
  const guestToken = user ? null : newSessionToken();
  const placedAt = new Date();

  const address: ShippingAddress = {
    recipientName: input.address.recipientName,
    phone: input.address.phone,
    line1: input.address.line1,
    line2: input.address.line2 || null,
    landmark: input.address.landmark || null,
    city: input.address.city,
    state: input.address.state,
    postalCode: input.address.postalCode,
    country: 'IN',
  };

  const orderId = await prisma.$transaction(
    async (tx) => {
      const cart = await tx.cart.findUnique({ where: whereOwner(owner) });
      if (!cart) throw emptyCart();
      // A double click or a second tab waits here, then finds the cart already emptied.
      await tx.$queryRaw`SELECT id FROM carts WHERE id = ${cart.id}::uuid FOR UPDATE`;

      const items = await tx.cartItem.findMany({
        where: { cartId: cart.id },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: itemInclude,
      });
      if (items.length === 0) throw emptyCart();

      const problems = items.flatMap((item) => {
        const status = availabilityOf(item);
        return status.ok ? [] : [{ itemId: item.id, productName: item.variant.product.name, reason: status.reason, stockLeft: status.stockLeft }];
      });
      if (problems.length > 0) throw new HttpError(409, 'CART_HAS_ISSUES', 'Some items in your cart need attention before you can pay', problems);

      const totals = computeTotals(
        items.map((item) => ({ unitPrice: item.variant.price, quantity: item.quantity, gstRate: item.variant.product.gstRate })),
        shipping,
      );

      // Two lines can share a variant (for example two personalised lines), so stock is reserved per variant.
      const demand = new Map<string, number>();
      for (const item of items) {
        if (item.variant.trackInventory) demand.set(item.variantId, (demand.get(item.variantId) ?? 0) + item.quantity);
      }

      // Variants are locked in a fixed order so two checkouts can never wait on each other.
      const reserved: { variantId: string; quantity: number; stockAfter: number }[] = [];
      for (const [variantId, quantity] of [...demand].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
        const { count } = await tx.productVariant.updateMany({
          where: { id: variantId, stockQuantity: { gte: quantity } },
          data: { stockQuantity: { decrement: quantity } },
        });
        const variant = await tx.productVariant.findUniqueOrThrow({ where: { id: variantId }, select: { stockQuantity: true } });
        if (count === 0) {
          throw new HttpError(409, 'INSUFFICIENT_STOCK', variant.stockQuantity === 0 ? 'An item just sold out' : `Only ${variant.stockQuantity} left of an item in your cart`, {
            variantId,
            available: variant.stockQuantity,
          });
        }
        reserved.push({ variantId, quantity, stockAfter: variant.stockQuantity });
      }

      const order = await tx.order.create({
        data: {
          userId: user?.id ?? null,
          accessTokenHash: guestToken?.tokenHash ?? null,
          customerEmail: input.contact.email,
          customerPhone: input.contact.phone,
          shippingAddress: { ...address },
          subtotal: totals.subtotal,
          shippingAmount: totals.shipping,
          taxAmount: totals.tax,
          totalAmount: totals.total,
          customerNote: input.note || null,
          expiresAt: new Date(placedAt.getTime() + ORDER_HOLD_MINUTES * 60_000),
        },
      });

      for (const [index, item] of items.entries()) {
        const { variant } = item;
        const { product } = variant;
        const total = lineTotal({ unitPrice: variant.price, quantity: item.quantity });
        const created = await tx.orderItem.create({
          data: {
            orderId: order.id,
            productId: product.id,
            variantId: variant.id,
            productName: product.name,
            sku: variant.sku,
            color: variant.color,
            size: variant.size,
            imageUrl: product.images[0]?.url ?? null,
            unitPrice: variant.price,
            quantity: item.quantity,
            lineTotal: total,
            hsnCode: product.hsnCode,
            gstRate: product.gstRate,
            taxAmount: containedTax(total, product.gstRate),
            // Explicit times keep the lines in cart order, because rows created in one transaction share a timestamp.
            createdAt: new Date(placedAt.getTime() + index),
          },
        });
        // The photos leave the cart line and belong to the order from now on; they stay private.
        if (item.designAssets.length > 0) {
          await tx.designAsset.updateMany({ where: { cartItemId: item.id }, data: { orderItemId: created.id, cartItemId: null } });
        }
      }

      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });

      await tx.orderStatusHistory.create({
        data: { orderId: order.id, fromStatus: null, toStatus: 'PENDING_PAYMENT', changedById: user?.id ?? null, note: 'Order placed' },
      });
      if (reserved.length > 0) {
        await tx.inventoryTransaction.createMany({
          data: reserved.map((r) => ({
            variantId: r.variantId,
            quantityChange: -r.quantity,
            stockAfter: r.stockAfter,
            reason: 'RESERVED' as const,
            orderId: order.id,
            note: `Reserved for order ${formatOrderNumber(order.orderNumber)}`,
          })),
        });
      }

      if (user && input.saveAddress) await saveAddress(tx, user.id, address);

      return order.id;
    },
    { timeout: 20_000, maxWait: 5_000 },
  );

  const order = await loadOrder(prisma, orderId);
  return { order: customerOrderDto(order!), trackingToken: guestToken?.token ?? null };
}

export interface Viewer {
  userId?: string;
  token?: string;
}

// Signed-in owners use their account; guests present the secret token from checkout.
function canView(order: { userId: string | null; accessTokenHash: string | null }, viewer: Viewer) {
  if (viewer.userId && order.userId === viewer.userId) return true;
  return !!viewer.token && !!order.accessTokenHash && order.accessTokenHash === hashToken(viewer.token);
}

// Anyone who may not see an order gets "not found", so order ids reveal nothing.
export async function findViewableOrder(id: string, viewer: Viewer) {
  const order = await prisma.order.findUnique({ where: { id } });
  if (!order || !canView(order, viewer)) throw new HttpError(404, 'NOT_FOUND', 'Order not found');
  return order;
}

export async function getOrder(id: string, viewer: Viewer) {
  const order = await loadOrder(prisma, id);
  if (!order || !canView(order, viewer)) throw new HttpError(404, 'NOT_FOUND', 'Order not found');
  return customerOrderDto(order);
}

// Payment confirmations, expiry and refunds all change one order; this makes them take turns.
export async function lockOrder(tx: Db, id: string) {
  await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
}
