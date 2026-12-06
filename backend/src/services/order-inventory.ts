import type { Prisma } from '../generated/prisma/client';

type Db = Prisma.TransactionClient;

// The ledger is the truth about what an order holds: RESERVED rows are negative, RELEASED rows positive.
async function ledgerTotals(tx: Db, orderId: string) {
  const rows = await tx.inventoryTransaction.findMany({
    where: { orderId, reason: { in: ['RESERVED', 'RELEASED'] } },
    select: { variantId: true, quantityChange: true, reason: true },
  });
  const reserved = new Map<string, number>();
  const released = new Map<string, number>();
  for (const row of rows) {
    const into = row.reason === 'RESERVED' ? reserved : released;
    into.set(row.variantId, (into.get(row.variantId) ?? 0) + Math.abs(row.quantityChange));
  }
  return { reserved, released };
}

// Gives back everything the order still holds. Variants are handled in id order, like checkout.
export async function releaseHeldStock(tx: Db, orderId: string, note: string) {
  const { reserved, released } = await ledgerTotals(tx, orderId);
  for (const variantId of [...reserved.keys()].sort()) {
    const held = reserved.get(variantId)! - (released.get(variantId) ?? 0);
    if (held <= 0) continue;
    const variant = await tx.productVariant.update({ where: { id: variantId }, data: { stockQuantity: { increment: held } }, select: { stockQuantity: true } });
    await tx.inventoryTransaction.create({
      data: { variantId, quantityChange: held, stockAfter: variant.stockQuantity, reason: 'RELEASED', orderId, note },
    });
  }
}

// Takes the stock again for an order whose hold was already released. All or nothing: false means something is gone.
export async function reserveReleasedStockAgain(tx: Db, orderId: string, note: string): Promise<boolean> {
  const { reserved, released } = await ledgerTotals(tx, orderId);
  const need = new Map<string, number>();
  for (const [variantId, quantity] of reserved) {
    const missing = Math.min(released.get(variantId) ?? 0, quantity);
    if (missing > 0) need.set(variantId, missing);
  }
  if (need.size === 0) return true;

  const ids = [...need.keys()].sort();
  const stock = await tx.$queryRaw<{ id: string; stock_quantity: number }[]>`
    SELECT id::text AS id, stock_quantity FROM product_variants WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
  const available = new Map(stock.map((row) => [row.id, row.stock_quantity]));
  if (ids.some((id) => (available.get(id) ?? 0) < need.get(id)!)) return false;

  for (const variantId of ids) {
    const quantity = need.get(variantId)!;
    const variant = await tx.productVariant.update({ where: { id: variantId }, data: { stockQuantity: { decrement: quantity } }, select: { stockQuantity: true } });
    await tx.inventoryTransaction.create({
      data: { variantId, quantityChange: -quantity, stockAfter: variant.stockQuantity, reason: 'RESERVED', orderId, note },
    });
  }
  return true;
}
