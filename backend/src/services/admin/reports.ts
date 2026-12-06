import { Prisma } from '../../generated/prisma/client';
import { prisma } from '../../lib/prisma';
import { addDays, istDayOf, startOfIstDay, startOfNextIstDay } from '../../utils/dates';
import { money } from '../../utils/money';
import type { SalesQuery } from '../../validators/admin.validators';
import { formatOrderNumber } from '../order.service';
import { listInventory } from './inventory';

const ZERO = new Prisma.Decimal(0);
const decimal = (value: string | null | undefined) => new Prisma.Decimal(value ?? 0);

// Money in: orders whose payment was confirmed in the period. Money out: refunds Razorpay finished in the period.
// Prices include GST, so every figure here includes GST too.
async function takings(from: Date, to: Date) {
  const [paid, refunded] = await Promise.all([
    prisma.order.aggregate({ where: { paidAt: { gte: from, lt: to } }, _sum: { totalAmount: true }, _count: { _all: true } }),
    prisma.refund.aggregate({ where: { status: 'PROCESSED', processedAt: { gte: from, lt: to } }, _sum: { amount: true } }),
  ]);
  const gross = paid._sum.totalAmount ?? ZERO;
  const refunds = refunded._sum.amount ?? ZERO;
  const orders = paid._count._all;
  return { orders, gross, refunds, net: gross.minus(refunds), average: orders > 0 ? gross.div(orders).toDecimalPlaces(2) : ZERO };
}

interface DayRow {
  day: string;
  amount: string;
  orders?: number;
}

// One row per Indian calendar day that has activity; days without any are filled in by the caller.
async function dailyFigures(from: Date, to: Date) {
  const [paid, refunded] = await Promise.all([
    prisma.$queryRaw<DayRow[]>`
      SELECT to_char((paid_at AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS day,
             SUM(total_amount)::text AS amount, COUNT(*)::int AS orders
      FROM orders WHERE paid_at >= ${from} AND paid_at < ${to} GROUP BY 1`,
    prisma.$queryRaw<DayRow[]>`
      SELECT to_char((processed_at AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS day, SUM(amount)::text AS amount
      FROM refunds WHERE status = 'PROCESSED' AND processed_at >= ${from} AND processed_at < ${to} GROUP BY 1`,
  ]);
  return { paid: new Map(paid.map((r) => [r.day, r])), refunded: new Map(refunded.map((r) => [r.day, r])) };
}

function eachDay(first: string, last: string): string[] {
  const days: string[] = [];
  for (let day = first; day <= last; day = addDays(day, 1)) days.push(day);
  return days;
}

export async function dashboard() {
  const today = istDayOf(new Date());
  const monthFirst = `${today.slice(0, 7)}-01`;
  const chartFirst = addDays(today, -29);
  const tomorrowStart = startOfNextIstDay(today);

  const [todayTakings, monthTakings, daily, statusCounts, stock, recent] = await Promise.all([
    takings(startOfIstDay(today), tomorrowStart),
    takings(startOfIstDay(monthFirst), tomorrowStart),
    dailyFigures(startOfIstDay(chartFirst), tomorrowStart),
    prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
    listInventory({ state: 'attention', page: 1, pageSize: 5 }),
    prisma.order.findMany({
      where: { paidAt: { not: null } },
      orderBy: [{ paidAt: 'desc' }, { id: 'asc' }],
      take: 5,
      select: { id: true, orderNumber: true, status: true, paymentStatus: true, totalAmount: true, createdAt: true, paidAt: true, customerEmail: true },
    }),
  ]);

  const countOf = (status: string) => statusCounts.find((s) => s.status === status)?._count._all ?? 0;
  const figures = (t: typeof todayTakings) => ({ orders: t.orders, revenue: money(t.net), refunds: money(t.refunds) });

  return {
    today: figures(todayTakings),
    month: figures(monthTakings),
    needsAction: { toConfirm: countOf('PAID'), toPack: countOf('CONFIRMED'), toShip: countOf('PACKED'), refundsPending: countOf('REFUND_PENDING') },
    lowStock: { out: stock.summary.out, low: stock.summary.low, items: stock.items },
    recentOrders: recent.map((o) => ({
      id: o.id,
      number: formatOrderNumber(o.orderNumber),
      status: o.status,
      paymentStatus: o.paymentStatus,
      total: money(o.totalAmount),
      email: o.customerEmail,
      paidAt: o.paidAt,
    })),
    chart: eachDay(chartFirst, today).map((day) => ({
      day,
      revenue: money(decimal(daily.paid.get(day)?.amount).minus(decimal(daily.refunded.get(day)?.amount))),
      orders: daily.paid.get(day)?.orders ?? 0,
    })),
  };
}

interface NamedSales {
  id?: string;
  name: string;
  units: number;
  sales: string;
}

export async function salesOverview(query: SalesQuery) {
  const today = istDayOf(new Date());
  const toDay = query.to ?? today;
  const fromDay = query.from ?? (query.to ? `${query.to.slice(0, 7)}-01` : `${today.slice(0, 7)}-01`);
  const from = startOfIstDay(fromDay);
  const to = startOfNextIstDay(toDay);

  // Refunded orders are left out of the item breakdowns so they do not inflate what sold.
  const [totals, byStatus, byType, topProducts, methods] = await Promise.all([
    takings(from, to),
    prisma.order.groupBy({ by: ['status'], where: { createdAt: { gte: from, lt: to } }, _count: { _all: true } }),
    prisma.$queryRaw<NamedSales[]>`
      SELECT c.name AS name, SUM(oi.quantity)::int AS units, SUM(oi.line_total)::text AS sales
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      JOIN product_categories pc ON pc.product_id = oi.product_id
      JOIN categories c ON c.id = pc.category_id
      JOIN categories g ON g.id = c.parent_id AND g.slug = 'type'
      WHERE o.paid_at >= ${from} AND o.paid_at < ${to} AND o.payment_status <> 'REFUNDED'
      GROUP BY c.id, c.name ORDER BY SUM(oi.line_total) DESC, c.name`,
    prisma.$queryRaw<NamedSales[]>`
      SELECT oi.product_id::text AS id, MAX(oi.product_name) AS name, SUM(oi.quantity)::int AS units, SUM(oi.line_total)::text AS sales
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      WHERE o.paid_at >= ${from} AND o.paid_at < ${to} AND o.payment_status <> 'REFUNDED'
      GROUP BY oi.product_id ORDER BY SUM(oi.line_total) DESC, MAX(oi.product_name) LIMIT 10`,
    prisma.$queryRaw<{ method: string; payments: number; amount: string }[]>`
      SELECT COALESCE(p.method, 'unknown') AS method, COUNT(*)::int AS payments, SUM(p.amount)::text AS amount
      FROM payments p
      JOIN orders o ON o.id = p.order_id
      WHERE p.status = 'CAPTURED' AND o.paid_at >= ${from} AND o.paid_at < ${to}
      GROUP BY 1 ORDER BY SUM(p.amount) DESC`,
  ]);

  return {
    range: { from: fromDay, to: toDay },
    totals: {
      orders: totals.orders,
      grossRevenue: money(totals.gross),
      refunds: money(totals.refunds),
      netRevenue: money(totals.net),
      averageOrderValue: money(totals.average),
    },
    byType: byType.map((r) => ({ name: r.name, units: r.units, sales: money(decimal(r.sales)) })),
    topProducts: topProducts.map((r) => ({ id: r.id!, name: r.name, units: r.units, sales: money(decimal(r.sales)) })),
    ordersByStatus: byStatus.map((s) => ({ status: s.status, count: s._count._all })).sort((a, b) => b.count - a.count),
    paymentMethods: methods.map((m) => ({ method: m.method, payments: m.payments, amount: money(decimal(m.amount)) })),
  };
}
