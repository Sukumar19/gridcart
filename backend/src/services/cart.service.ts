import { env } from '../config/env';
import { Prisma } from '../generated/prisma/client';
import { prisma } from '../lib/prisma';
import { hashToken, newSessionToken } from '../lib/session-token';
import { publicUrl } from '../lib/storage';
import { privatePhotoPath, removePrivatePhoto, savePrivatePhoto } from '../lib/storage/private';
import { HttpError } from '../utils/http-error';
import { money } from '../utils/money';
import { MAX_QUANTITY, type AddItemInput } from '../validators/cart.validators';
import { computeTotals, freeShippingProgress, lineTotal, type ShippingRule } from './pricing';
import { getShippingSettings } from './settings.service';

type Db = Prisma.TransactionClient;

export type CartOwner = { userId: string } | { guestToken: string };
export interface Mutation {
  owner: CartOwner;
  newToken?: string;
}

const MAX_LINES = 50;
const MAX_PENDING_PHOTOS = 20;

export const itemInclude = {
  designAssets: { orderBy: { createdAt: 'asc' } },
  variant: {
    include: {
      product: { include: { images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }], take: 1 } } },
    },
  },
} satisfies Prisma.CartItemInclude;

export type CartItemRow = Prisma.CartItemGetPayload<{ include: typeof itemInclude }>;
type PhotoRow = Pick<Prisma.DesignAssetGetPayload<object>, 'id' | 'width' | 'height' | 'mimeType' | 'sizeBytes'>;

// ------------------------------------------------------------ ownership

export const whereOwner = (owner: CartOwner) => ('userId' in owner ? { userId: owner.userId } : { guestTokenHash: hashToken(owner.guestToken) });

const findCart = (db: Db, owner: CartOwner) => db.cart.findUnique({ where: whereOwner(owner) });

// Creates the cart on first use. A guest cookie that no longer matches any cart gets a fresh token.
async function ensureCart(db: Db, owner: CartOwner | null) {
  if (owner) {
    const existing = await findCart(db, owner);
    if (existing) return { cart: existing, owner, newToken: undefined };
    if ('userId' in owner) {
      const cart = await db.cart.upsert({ where: { userId: owner.userId }, create: { userId: owner.userId }, update: {} });
      return { cart, owner, newToken: undefined };
    }
  }
  const { token, tokenHash } = newSessionToken();
  const cart = await db.cart.create({ data: { guestTokenHash: tokenHash } });
  return { cart, owner: { guestToken: token } as CartOwner, newToken: token };
}

async function requireCart(owner: CartOwner | null) {
  const cart = owner ? await findCart(prisma, owner) : null;
  if (!cart) throw new HttpError(404, 'NOT_FOUND', 'Cart item not found');
  return cart;
}

// ------------------------------------------------------------ reading

export type Availability = { ok: true } | { ok: false; reason: 'UNAVAILABLE' | 'SOLD_OUT' | 'NOT_ENOUGH_STOCK' | 'PHOTOS_MISSING'; stockLeft?: number };

export function availabilityOf(item: CartItemRow): Availability {
  const variant = item.variant;
  const product = variant.product;
  if (product.status !== 'ACTIVE' || !variant.isActive) return { ok: false, reason: 'UNAVAILABLE' };
  if (variant.trackInventory) {
    if (variant.stockQuantity <= 0) return { ok: false, reason: 'SOLD_OUT' };
    if (variant.stockQuantity < item.quantity) return { ok: false, reason: 'NOT_ENOUGH_STOCK', stockLeft: variant.stockQuantity };
  }
  if (product.isCustomizable && (item.designAssets.length < 1 || item.designAssets.length > product.maxCustomImages)) {
    return { ok: false, reason: 'PHOTOS_MISSING' };
  }
  return { ok: true };
}

export const photoDto = (a: PhotoRow) => ({
  id: a.id,
  width: a.width,
  height: a.height,
  mimeType: a.mimeType,
  sizeBytes: a.sizeBytes,
  previewUrl: new URL(`/api/photos/${a.id}/file`, env.PUBLIC_API_URL).toString(),
});

function buildCart(items: CartItemRow[], shipping: ShippingRule) {
  const lines = items.map((item) => ({ item, status: availabilityOf(item) }));
  // Lines that cannot be bought are shown with a warning but never counted in the totals.
  const payable = lines.filter((l) => l.status.ok);
  const totals = computeTotals(
    payable.map((l) => ({ unitPrice: l.item.variant.price, quantity: l.item.quantity, gstRate: l.item.variant.product.gstRate })),
    shipping,
  );
  const progress = freeShippingProgress(totals.subtotal, shipping);
  const issues = lines.length - payable.length;

  return {
    items: lines.map(({ item, status }) => {
      const variant = item.variant;
      const product = variant.product;
      const image = product.images[0];
      return {
        id: item.id,
        quantity: item.quantity,
        unitPrice: money(variant.price),
        compareAtPrice: variant.compareAtPrice && variant.compareAtPrice.greaterThan(variant.price) ? money(variant.compareAtPrice) : null,
        lineTotal: money(lineTotal({ unitPrice: variant.price, quantity: item.quantity })),
        product: {
          id: product.id,
          slug: product.slug,
          name: product.name,
          isCustomizable: product.isCustomizable,
          maxCustomImages: product.isCustomizable ? product.maxCustomImages : null,
          imageUrl: image ? publicUrl(image.url) : null,
        },
        variant: { id: variant.id, sku: variant.sku, color: variant.color, colorHex: variant.colorHex, size: variant.size },
        photos: item.designAssets.map(photoDto),
        availability: status.ok ? { ok: true as const } : status,
      };
    }),
    summary: {
      itemCount: items.reduce((sum, i) => sum + i.quantity, 0),
      subtotal: money(totals.subtotal),
      shipping: money(totals.shipping),
      taxIncluded: money(totals.tax),
      total: money(totals.total),
      freeShipping: {
        threshold: progress.threshold ? money(progress.threshold) : null,
        remaining: progress.remaining ? money(progress.remaining) : null,
        achieved: progress.achieved,
      },
      issues,
      canCheckout: items.length > 0 && issues === 0,
    },
  };
}

export async function getCart(owner: CartOwner | null) {
  const [shipping, cart] = await Promise.all([
    getShippingSettings(),
    owner ? prisma.cart.findUnique({ where: whereOwner(owner), include: { items: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: itemInclude } } }) : null,
  ]);
  return buildCart(cart?.items ?? [], shipping);
}

// ------------------------------------------------------------ changing the cart

const notEnough = (available: number) =>
  new HttpError(409, 'INSUFFICIENT_STOCK', available === 0 ? 'This item is sold out' : `Only ${available} in stock`, { available });

export async function addItem(owner: CartOwner | null, input: AddItemInput): Promise<Mutation> {
  return prisma.$transaction(async (tx) => {
    const variant = await tx.productVariant.findUnique({
      where: { id: input.variantId },
      include: { product: { select: { status: true, isCustomizable: true, maxCustomImages: true } } },
    });
    if (!variant || !variant.isActive || variant.product.status !== 'ACTIVE') {
      throw new HttpError(409, 'NOT_AVAILABLE', 'This item is no longer available');
    }

    const { isCustomizable, maxCustomImages } = variant.product;
    const photoIds = [...new Set(input.designAssetIds ?? [])];
    if (isCustomizable && (photoIds.length < 1 || photoIds.length > maxCustomImages)) {
      const message = maxCustomImages === 1 ? 'Add your photo to continue' : `Add between 1 and ${maxCustomImages} photos to continue`;
      throw new HttpError(400, 'PHOTOS_REQUIRED', message, [{ field: 'designAssetIds', message }]);
    }
    if (!isCustomizable && photoIds.length > 0) throw new HttpError(400, 'PHOTOS_NOT_ALLOWED', 'This gift cannot be personalised with photos');

    const { cart, owner: resolved, newToken } = await ensureCart(tx, owner);

    if (isCustomizable) {
      const found = await tx.designAsset.count({ where: { id: { in: photoIds }, cartId: cart.id, cartItemId: null, orderItemId: null } });
      if (found !== photoIds.length) throw new HttpError(400, 'INVALID_PHOTOS', 'One of the photos is missing or already used. Please upload it again.');
    }

    const lines = await tx.cartItem.findMany({
      where: { cartId: cart.id },
      select: { id: true, variantId: true, quantity: true, _count: { select: { designAssets: true } } },
    });
    // Personalised lines stay separate because each carries its own photos.
    const existing = isCustomizable ? undefined : lines.find((l) => l.variantId === variant.id && l._count.designAssets === 0);
    const total = (existing?.quantity ?? 0) + input.quantity;

    if (total > MAX_QUANTITY) throw new HttpError(409, 'QUANTITY_LIMIT', `You can order at most ${MAX_QUANTITY} of one item`);
    if (variant.trackInventory && total > variant.stockQuantity) throw notEnough(variant.stockQuantity);
    if (!existing && lines.length >= MAX_LINES) throw new HttpError(409, 'CART_FULL', 'Your cart is full. Please check out or remove something first.');

    if (existing) {
      await tx.cartItem.update({ where: { id: existing.id }, data: { quantity: total } });
    } else {
      const item = await tx.cartItem.create({ data: { cartId: cart.id, variantId: variant.id, quantity: input.quantity } });
      if (photoIds.length > 0) await tx.designAsset.updateMany({ where: { id: { in: photoIds } }, data: { cartItemId: item.id } });
    }
    return { owner: resolved, newToken };
  });
}

export async function updateItem(owner: CartOwner | null, itemId: string, quantity: number): Promise<Mutation> {
  const cart = await requireCart(owner);
  await prisma.$transaction(async (tx) => {
    const item = await tx.cartItem.findFirst({ where: { id: itemId, cartId: cart.id }, include: { variant: { select: { trackInventory: true, stockQuantity: true } } } });
    if (!item) throw new HttpError(404, 'NOT_FOUND', 'Cart item not found');
    if (item.variant.trackInventory && quantity > item.variant.stockQuantity) throw notEnough(item.variant.stockQuantity);
    await tx.cartItem.update({ where: { id: itemId }, data: { quantity } });
  });
  return { owner: owner! };
}

export async function removeItem(owner: CartOwner | null, itemId: string): Promise<Mutation> {
  const cart = await requireCart(owner);
  const photoIds = await prisma.$transaction(async (tx) => {
    const item = await tx.cartItem.findFirst({ where: { id: itemId, cartId: cart.id }, include: { designAssets: { select: { id: true, publicId: true } } } });
    if (!item) throw new HttpError(404, 'NOT_FOUND', 'Cart item not found');
    await tx.designAsset.deleteMany({ where: { cartItemId: itemId } });
    await tx.cartItem.delete({ where: { id: itemId } });
    return item.designAssets.map((a) => a.publicId);
  });
  await Promise.all(photoIds.map((id) => removePrivatePhoto(id).catch(() => undefined)));
  return { owner: owner! };
}

// ------------------------------------------------------------ customer photos

export async function addPhoto(owner: CartOwner | null, buffer: Buffer) {
  // Checked and stored first, so a bad file never creates a cart.
  const stored = await savePrivatePhoto(buffer);
  try {
    return await prisma.$transaction(async (tx) => {
      const { cart, owner: resolved, newToken } = await ensureCart(tx, owner);
      const pending = await tx.designAsset.count({ where: { cartId: cart.id, cartItemId: null, orderItemId: null } });
      if (pending >= MAX_PENDING_PHOTOS) throw new HttpError(409, 'TOO_MANY_PHOTOS', 'Too many photos are waiting. Add them to your cart or remove some first.');

      const asset = await tx.designAsset.create({
        data: {
          cartId: cart.id,
          url: `private:${stored.publicId}`,
          publicId: stored.publicId,
          mimeType: stored.mimeType,
          sizeBytes: stored.sizeBytes,
          width: stored.width,
          height: stored.height,
        },
      });
      return { owner: resolved, newToken, photo: photoDto(asset) };
    });
  } catch (err) {
    await removePrivatePhoto(stored.publicId).catch(() => undefined);
    throw err;
  }
}

export async function deletePhoto(owner: CartOwner | null, photoId: string): Promise<void> {
  const cart = await requireCart(owner);
  const asset = await prisma.designAsset.findFirst({ where: { id: photoId, cartId: cart.id } });
  if (!asset) throw new HttpError(404, 'NOT_FOUND', 'Photo not found');
  if (asset.cartItemId || asset.orderItemId) throw new HttpError(409, 'PHOTO_IN_USE', 'This photo is part of an item in your cart. Remove the item instead.');
  await prisma.designAsset.delete({ where: { id: photoId } });
  await removePrivatePhoto(asset.publicId).catch(() => undefined);
}

// Only the cart's owner and admins may read a photo. Anyone else gets "not found", so ids reveal nothing.
export async function findPhotoFile(photoId: string, viewer: { owner: CartOwner | null; isAdmin: boolean }) {
  const notFound = () => new HttpError(404, 'NOT_FOUND', 'Photo not found');
  const asset = await prisma.designAsset.findUnique({
    where: { id: photoId },
    include: { cart: { select: { userId: true, guestTokenHash: true } } },
  });
  if (!asset) throw notFound();

  let allowed = viewer.isAdmin;
  if (!allowed && viewer.owner && asset.cart) {
    allowed = 'userId' in viewer.owner ? asset.cart.userId === viewer.owner.userId : asset.cart.guestTokenHash === hashToken(viewer.owner.guestToken);
  }
  const file = privatePhotoPath(asset.publicId);
  if (!allowed || !file) throw notFound();
  return { file, mimeType: asset.mimeType };
}

// ------------------------------------------------------------ signing in

// Items added as a guest follow the customer into their account.
export async function mergeGuestCart(guestToken: string, userId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const guest = await tx.cart.findUnique({
      where: { guestTokenHash: hashToken(guestToken) },
      include: { items: { include: { designAssets: { select: { id: true } } } } },
    });
    if (!guest) return;

    const mine = await tx.cart.upsert({ where: { userId }, create: { userId }, update: {} });
    const mineLines = await tx.cartItem.findMany({ where: { cartId: mine.id }, select: { id: true, variantId: true, quantity: true, _count: { select: { designAssets: true } } } });

    for (const item of guest.items) {
      const target = item.designAssets.length === 0 ? mineLines.find((l) => l.variantId === item.variantId && l._count.designAssets === 0) : undefined;
      if (target) {
        await tx.cartItem.update({ where: { id: target.id }, data: { quantity: Math.min(MAX_QUANTITY, target.quantity + item.quantity) } });
        await tx.cartItem.delete({ where: { id: item.id } });
      } else {
        await tx.cartItem.update({ where: { id: item.id }, data: { cartId: mine.id } });
      }
    }
    // Photos that were uploaded but not yet in a line come along too.
    await tx.designAsset.updateMany({ where: { cartId: guest.id }, data: { cartId: mine.id } });
    await tx.cart.delete({ where: { id: guest.id } });
  });
}
