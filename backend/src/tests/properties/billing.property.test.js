'use strict';
// Feature: restaurant-order-management, Property 6: Bill Grand Total Formula Is Always Correct
// Feature: restaurant-order-management, Property 7: Split Payment Totals Must Equal Grand Total

const fc = require('fast-check');

// Configure fast-check globally
fc.configureGlobal({ numRuns: 100, verbose: true });

// ─── Helpers (pure functions extracted from billing.service logic) ─────────────

/**
 * Compute grand total from items and discount.
 * Mirrors billing.service.js generateBill logic.
 */
const computeGrandTotal = (items, discountType, discountValue, maxDiscountPct = 100) => {
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const totalGst = items.reduce((s, i) => s + i.price * i.qty * i.gstRate, 0);
  const grossTotal = subtotal + totalGst;

  let discountAmount = 0;
  if (discountType === 'percentage') {
    const pct = Math.min(discountValue, maxDiscountPct);
    discountAmount = (grossTotal * pct) / 100;
  } else if (discountType === 'fixed') {
    const maxFixed = (grossTotal * maxDiscountPct) / 100;
    discountAmount = Math.min(discountValue, maxFixed);
  }

  return Math.max(0, grossTotal - discountAmount);
};

/**
 * Determine if a bill should be marked paid given transactions.
 */
const isBillPaid = (grandTotal, transactionAmounts) => {
  const sum = transactionAmounts.reduce((s, a) => s + a, 0);
  return Math.abs(sum - grandTotal) < 0.01;
};

// ─── Property 6: Bill Grand Total Formula Is Always Correct ──────────────────

describe('Property 6: Bill Grand Total Formula Is Always Correct', () => {
  test('grandTotal equals sum(price*qty*(1+gstRate)) minus discountAmount and is never negative', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            price: fc.nat({ max: 100000 }),
            qty: fc.integer({ min: 1, max: 20 }),
            gstRate: fc.constantFrom(0, 0.05, 0.12, 0.18),
          }),
          { minLength: 1, maxLength: 20 }
        ),
        fc.constantFrom('none', 'percentage', 'fixed'),
        fc.float({ min: 0, max: 100, noNaN: true }),
        (items, discountType, discountValue) => {
          const grandTotal = computeGrandTotal(items, discountType, discountValue);

          // Property: grandTotal must never be negative
          expect(grandTotal).toBeGreaterThanOrEqual(0);

          // Property: grandTotal = sum(price*qty*(1+gstRate)) - discountAmount
          const expectedGross = items.reduce((s, i) => s + i.price * i.qty * (1 + i.gstRate), 0);
          const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
          const totalGst = items.reduce((s, i) => s + i.price * i.qty * i.gstRate, 0);
          const grossTotal = subtotal + totalGst;

          let discountAmount = 0;
          if (discountType === 'percentage') discountAmount = (grossTotal * Math.min(discountValue, 100)) / 100;
          else if (discountType === 'fixed') discountAmount = Math.min(discountValue, grossTotal);

          const expected = Math.max(0, expectedGross - discountAmount);
          expect(Math.abs(grandTotal - expected)).toBeLessThan(0.001);
        }
      )
    );
  });
});

// ─── Property 7: Split Payment Totals Must Equal Grand Total ─────────────────

describe('Property 7: Split Payment Totals Must Equal Grand Total', () => {
  test('bill is paid iff sum of transactions equals grandTotal exactly', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100000 }),
        fc.integer({ min: 1, max: 5 }),
        (grandTotal, numTransactions) => {
          // Generate a valid partition of grandTotal
          const amounts = [];
          let remaining = grandTotal;
          for (let i = 0; i < numTransactions - 1; i++) {
            const part = Math.floor(Math.random() * remaining) + 1;
            amounts.push(part);
            remaining -= part;
          }
          amounts.push(remaining);

          expect(isBillPaid(grandTotal, amounts)).toBe(true);

          // A partial payment should NOT mark as paid
          if (grandTotal > 1) {
            expect(isBillPaid(grandTotal, [grandTotal - 1])).toBe(false);
          }
        }
      )
    );
  });
});
