import { Prisma } from '../generated/prisma/client';

type Decimal = Prisma.Decimal;

export interface PricedLine {
  unitPrice: Decimal;
  quantity: number;
  gstRate: Decimal | null;
}

export interface ShippingRule {
  flatFee: number;
  freeAbove: number | null;
}

const ZERO = new Prisma.Decimal(0);

export const lineTotal = (line: Pick<PricedLine, 'unitPrice' | 'quantity'>): Decimal => line.unitPrice.mul(line.quantity);

// Prices include GST, so the tax inside an amount is amount * rate / (100 + rate), rounded to the paisa.
export function containedTax(total: Decimal, rate: Decimal | null): Decimal {
  if (!rate || rate.isZero()) return ZERO;
  return total.mul(rate).div(rate.plus(100)).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

// "Free from 499" means 499 and over.
export function shippingFor(subtotal: Decimal, rule: ShippingRule): Decimal {
  if (subtotal.isZero()) return ZERO;
  if (rule.freeAbove !== null && subtotal.greaterThanOrEqualTo(rule.freeAbove)) return ZERO;
  return new Prisma.Decimal(rule.flatFee);
}

export function freeShippingProgress(subtotal: Decimal, rule: ShippingRule) {
  if (rule.freeAbove === null || rule.flatFee === 0) return { threshold: null, remaining: null, achieved: rule.flatFee === 0 };
  const threshold = new Prisma.Decimal(rule.freeAbove);
  const achieved = subtotal.greaterThanOrEqualTo(threshold);
  return { threshold, remaining: achieved ? ZERO : threshold.minus(subtotal), achieved };
}

// Used by the cart and, later, by checkout, so the customer always sees the same numbers that are charged.
export function computeTotals(lines: PricedLine[], rule: ShippingRule) {
  const subtotal = lines.reduce((sum, line) => sum.plus(lineTotal(line)), ZERO);
  const tax = lines.reduce((sum, line) => sum.plus(containedTax(lineTotal(line), line.gstRate)), ZERO);
  const shipping = shippingFor(subtotal, rule);
  return { subtotal, shipping, tax, total: subtotal.plus(shipping) };
}
