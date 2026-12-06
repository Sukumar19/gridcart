import { randomBytes } from 'node:crypto';
import type { Address, OrderStatus, Prisma, User } from '../generated/prisma/client';
import { hashPassword, verifyPassword } from '../lib/password';
import { prisma } from '../lib/prisma';
import { publicUrl } from '../lib/storage';
import { removePrivatePhoto } from '../lib/storage/private';
import { HttpError } from '../utils/http-error';
import { logError } from '../utils/log';
import { money } from '../utils/money';
import type { AddressCreateInput, AddressUpdateInput, ProfileInput } from '../validators/account.validators';
import { toPublicUser } from './auth.service';
import { formatOrderNumber, MAX_SAVED_ADDRESSES } from './order.service';

type Db = Prisma.TransactionClient;

const notFound = (what: string) => new HttpError(404, 'NOT_FOUND', `${what} not found`);

// Address changes for one customer take turns, so two taps can never leave two defaults.
async function lockUser(tx: Db, userId: string) {
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
}

// ------------------------------------------------------------ profile

export async function updateProfile(userId: string, input: ProfileInput) {
  const user = await prisma.user.update({ where: { id: userId }, data: { firstName: input.firstName, lastName: input.lastName, phone: input.phone } });
  return toPublicUser(user);
}

// ------------------------------------------------------------ address book

export const addressDto = (a: Address) => ({
  id: a.id,
  label: a.label,
  recipientName: a.recipientName,
  phone: a.phone,
  line1: a.line1,
  line2: a.line2,
  landmark: a.landmark,
  city: a.city,
  state: a.state,
  postalCode: a.postalCode,
  isDefault: a.isDefault,
});

const fieldsOf = (input: AddressUpdateInput) => ({
  label: input.label,
  recipientName: input.recipientName,
  phone: input.phone,
  line1: input.line1,
  line2: input.line2 || null,
  landmark: input.landmark || null,
  city: input.city,
  state: input.state,
  postalCode: input.postalCode,
});

export async function listAddresses(userId: string) {
  const rows = await prisma.address.findMany({ where: { userId }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }] });
  return rows.map(addressDto);
}

export async function createAddress(userId: string, input: AddressCreateInput) {
  const created = await prisma.$transaction(async (tx) => {
    await lockUser(tx, userId);
    const count = await tx.address.count({ where: { userId } });
    if (count >= MAX_SAVED_ADDRESSES) {
      throw new HttpError(409, 'ADDRESS_LIMIT', `You can keep up to ${MAX_SAVED_ADDRESSES} addresses. Delete one to add another.`);
    }
    // The first address is always the default.
    const makeDefault = input.isDefault || count === 0;
    if (makeDefault) await tx.address.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } });
    return tx.address.create({ data: { userId, ...fieldsOf(input), isDefault: makeDefault } });
  });
  return addressDto(created);
}

export async function updateAddress(userId: string, id: string, input: AddressUpdateInput) {
  const { count } = await prisma.address.updateMany({ where: { id, userId }, data: fieldsOf(input) });
  if (count === 0) throw notFound('Address');
  return addressDto(await prisma.address.findUniqueOrThrow({ where: { id } }));
}

export async function setDefaultAddress(userId: string, id: string) {
  const updated = await prisma.$transaction(async (tx) => {
    await lockUser(tx, userId);
    if (!(await tx.address.findFirst({ where: { id, userId }, select: { id: true } }))) throw notFound('Address');
    await tx.address.updateMany({ where: { userId, isDefault: true, id: { not: id } }, data: { isDefault: false } });
    return tx.address.update({ where: { id }, data: { isDefault: true } });
  });
  return addressDto(updated);
}

export async function deleteAddress(userId: string, id: string) {
  await prisma.$transaction(async (tx) => {
    await lockUser(tx, userId);
    const found = await tx.address.findFirst({ where: { id, userId } });
    if (!found) throw notFound('Address');
    await tx.address.delete({ where: { id } });

    // Never leave a customer with addresses and no default: the most recently added one takes over.
    if (found.isDefault) {
      const next = await tx.address.findFirst({ where: { userId }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], select: { id: true } });
      if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
    }
  });
}

// ------------------------------------------------------------ order history

// Orders that never took money and ended (expired or cancelled while unpaid) are noise for the customer, so they are hidden.
export async function listMyOrders(userId: string, page: number, pageSize: number) {
  const where: Prisma.OrderWhereInput = { userId, OR: [{ paidAt: { not: null } }, { status: { in: ['PENDING_PAYMENT', 'PAYMENT_FAILED'] } }] };
  const [total, rows] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        orderNumber: true,
        status: true,
        paymentStatus: true,
        totalAmount: true,
        createdAt: true,
        items: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true, productName: true, imageUrl: true, quantity: true } },
      },
    }),
  ]);

  return {
    items: rows.map((o) => ({
      id: o.id,
      number: formatOrderNumber(o.orderNumber),
      status: o.status,
      paymentStatus: o.paymentStatus,
      createdAt: o.createdAt,
      total: money(o.totalAmount),
      itemCount: o.items.reduce((sum, i) => sum + i.quantity, 0),
      items: o.items.slice(0, 3).map((i) => ({ id: i.id, name: i.productName, quantity: i.quantity, imageUrl: i.imageUrl ? publicUrl(i.imageUrl) : null })),
    })),
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

// ------------------------------------------------------------ deleting the account

// Goods or money are still on the move for these, so the account has to stay until they are done.
const IN_PROGRESS: OrderStatus[] = ['PAID', 'CONFIRMED', 'PACKED', 'SHIPPED', 'REFUND_PENDING'];

// The account is anonymised, not erased: past orders must be kept for tax records, and they keep their own copy of the
// contact and delivery details. Everything that only existed for signing in and shopping is removed.
export async function deleteAccount(user: User, password: string) {
  if (user.role !== 'CUSTOMER') throw new HttpError(403, 'FORBIDDEN', 'Admin accounts cannot be deleted here');
  if (!(await verifyPassword(user.passwordHash, password))) {
    throw new HttpError(400, 'WRONG_PASSWORD', 'Your password is not correct', [{ field: 'password', message: 'Your password is not correct' }]);
  }
  // Nobody can sign in with this: the random password is never shown or stored anywhere else.
  const lockedPassword = await hashPassword(randomBytes(32).toString('base64url'));

  const leftoverPhotos = await prisma.$transaction(
    async (tx) => {
      await lockUser(tx, user.id);
      if ((await tx.order.count({ where: { userId: user.id, status: { in: IN_PROGRESS } } })) > 0) {
        throw new HttpError(409, 'ORDERS_IN_PROGRESS', 'You have orders that are still being made, shipped or refunded. You can delete your account once they are finished.');
      }

      // Photos still sitting in the cart are of no use to anyone. Photos on past orders stay with the order.
      const cart = await tx.cart.findUnique({ where: { userId: user.id }, select: { id: true } });
      let photos: { publicId: string }[] = [];
      if (cart) {
        photos = await tx.designAsset.findMany({ where: { cartId: cart.id, orderItemId: null }, select: { publicId: true } });
        await tx.designAsset.deleteMany({ where: { cartId: cart.id, orderItemId: null } });
        await tx.cart.delete({ where: { id: cart.id } });
      }

      await tx.address.deleteMany({ where: { userId: user.id } });
      await tx.authSession.deleteMany({ where: { userId: user.id } });
      await tx.oneTimeToken.deleteMany({ where: { userId: user.id } });
      await tx.user.update({
        where: { id: user.id },
        data: {
          email: `deleted-${user.id}@deleted.invalid`,
          firstName: 'Deleted',
          lastName: null,
          phone: null,
          avatarUrl: null,
          passwordHash: lockedPassword,
          isActive: false,
          emailVerifiedAt: null,
        },
      });
      return photos;
    },
    { timeout: 20_000, maxWait: 5_000 },
  );

  // Files go after the database is committed; a leftover file is harmless, a missing one for a live row is not.
  for (const { publicId } of leftoverPhotos) {
    await removePrivatePhoto(publicId).catch((err) => logError('Could not remove a photo of a deleted account', err));
  }
}
