import { describe, expect, it } from 'vitest';
import { Prisma } from '../src/generated/prisma/client';
import { computeTotals, containedTax, freeShippingProgress, shippingFor } from '../src/services/pricing';

const d = (value: number | string) => new Prisma.Decimal(value);

describe('containedTax', () => {
  it('extracts the GST that is already inside a GST-inclusive price', () => {
    expect(containedTax(d(1180), d(18)).toFixed(2)).toBe('180.00');
    expect(containedTax(d(105), d(5)).toFixed(2)).toBe('5.00');
  });

  it('rounds to the paisa, half up', () => {
    expect(containedTax(d(100), d(18)).toFixed(2)).toBe('15.25');
    expect(containedTax(d(300), d(18)).toFixed(2)).toBe('45.76');
  });

  it('is zero for exempt goods and for a missing rate', () => {
    expect(containedTax(d(500), d(0)).toFixed(2)).toBe('0.00');
    expect(containedTax(d(500), null).toFixed(2)).toBe('0.00');
  });
});

describe('shipping', () => {
  const rule = { flatFee: 40, freeAbove: 499 };

  it('charges the flat fee below the threshold and is free at exactly the threshold', () => {
    expect(shippingFor(d('498.99'), rule).toFixed(2)).toBe('40.00');
    expect(shippingFor(d(499), rule).toFixed(2)).toBe('0.00');
    expect(shippingFor(d(1200), rule).toFixed(2)).toBe('0.00');
  });

  it('charges nothing for an empty cart', () => {
    expect(shippingFor(d(0), rule).toFixed(2)).toBe('0.00');
  });

  it('always charges the fee when there is no free-shipping threshold, and never when the fee is zero', () => {
    expect(shippingFor(d(5000), { flatFee: 40, freeAbove: null }).toFixed(2)).toBe('40.00');
    expect(shippingFor(d(10), { flatFee: 0, freeAbove: 499 }).toFixed(2)).toBe('0.00');
  });

  it('reports how far the customer is from free shipping', () => {
    const near = freeShippingProgress(d(300), rule);
    expect(near.remaining?.toFixed(2)).toBe('199.00');
    expect(near.achieved).toBe(false);
    expect(freeShippingProgress(d(499), rule).achieved).toBe(true);
    expect(freeShippingProgress(d(100), { flatFee: 40, freeAbove: null }).threshold).toBeNull();
  });
});

describe('computeTotals', () => {
  it('adds lines, the tax inside them, and shipping', () => {
    const totals = computeTotals(
      [
        { unitPrice: d(300), quantity: 1, gstRate: d(18) },
        { unitPrice: d(100), quantity: 2, gstRate: d(0) },
      ],
      { flatFee: 40, freeAbove: 999 },
    );
    expect(totals.subtotal.toFixed(2)).toBe('500.00');
    expect(totals.tax.toFixed(2)).toBe('45.76');
    expect(totals.shipping.toFixed(2)).toBe('40.00');
    expect(totals.total.toFixed(2)).toBe('540.00');
  });

  it('is all zero for an empty cart', () => {
    const totals = computeTotals([], { flatFee: 40, freeAbove: 499 });
    expect([totals.subtotal, totals.shipping, totals.tax, totals.total].map((v) => v.toFixed(2))).toEqual(['0.00', '0.00', '0.00', '0.00']);
  });
});
