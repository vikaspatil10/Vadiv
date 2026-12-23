'use strict';
// Feature: restaurant-order-management, Property 6: Bill Grand Total Formula Is Always Correct
// Feature: restaurant-order-management, Property 7: Split Payment Totals Must Equal Grand Total

const fc = require('fast-check');
const billingService = require('../../services/billing.service');
const billRepo = require('../../repositories/bill.repository');
const orderRepo = require('../../repositories/order.repository');
const Setting = require('../../models/Setting');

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

// ─── Bill Sync After Adding More Items ───────────────────────────────────────

describe('Unpaid Bill Sync With Updated Order Items', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('buildBillFinancials computes matching line totals, GST breakdown, and grand total', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            menuItemId: fc.constant('507f1f77bcf86cd799439011'),
            quantity: fc.integer({ min: 1, max: 20 }),
            menuItemSnapshot: fc.record({
              name: fc.constantFrom('Mataka Dahi', 'Lasoon Fry Combo', 'Water Bottle'),
              price: fc.nat({ max: 10000 }),
              gstRate: fc.constantFrom(0, 0.05, 0.12, 0.18),
              gstType: fc.constant('exclusive'),
            }),
          }),
          { minLength: 1, maxLength: 15 }
        ),
        fc.constantFrom('none', 'percentage', 'fixed'),
        fc.float({ min: 0, max: 50, noNaN: true }),
        (activeItems, discountType, discountValue) => {
          const result = billingService.buildBillFinancials(activeItems, discountType, discountValue, 50);
          const expectedGrand = computeGrandTotal(
            activeItems.map((item) => ({
              price: item.menuItemSnapshot.price,
              qty: item.quantity,
              gstRate: item.menuItemSnapshot.gstRate,
            })),
            discountType,
            discountValue,
            50
          );

          const expectedMergedCount = new Set(
            activeItems.map(
              (item) => `${item.menuItemId}|${item.menuItemSnapshot.price}|${item.menuItemSnapshot.gstRate}|exclusive`
            )
          ).size;

          expect(result.items).toHaveLength(expectedMergedCount);
          expect(Math.abs(result.grandTotal - expectedGrand)).toBeLessThan(0.001);
        }
      )
    );
  });

  test('getBillByOrderId resyncs a stale unpaid bill when more items are added to the order', async () => {
    const branchId = '507f1f77bcf86cd799439001';
    const orderId = '507f1f77bcf86cd799439002';
    const billId = '507f1f77bcf86cd799439003';

    const staleBill = {
      _id: billId,
      branchId,
      orderId: { _id: orderId, orderNumber: 'ORD-BR1-001' },
      status: 'unpaid',
      discountType: 'percentage',
      discountValue: 10,
      discountAmount: 4,
      subtotal: 40,
      totalGst: 0,
      gstBreakdown: [{ rate: 0, taxableAmount: 40, gstAmount: 0 }],
      grandTotal: 36,
      items: [
        {
          menuItemId: '507f1f77bcf86cd799439011',
          name: 'Mataka Dahi',
          quantity: 1,
          unitPrice: 40,
          gstRate: 0,
          lineTotal: 40,
          gstAmount: 0,
        },
      ],
    };

    const updatedOrder = {
      _id: orderId,
      branchId,
      items: [
        {
          status: 'pending',
          menuItemId: '507f1f77bcf86cd799439011',
          quantity: 1,
          menuItemSnapshot: { name: 'Mataka Dahi', price: 40, gstRate: 0 },
        },
        {
          status: 'pending',
          menuItemId: '507f1f77bcf86cd799439012',
          quantity: 1,
          menuItemSnapshot: { name: 'Lasoon Fry Combo', price: 160, gstRate: 0 },
        },
        {
          status: 'cancelled',
          menuItemId: '507f1f77bcf86cd799439013',
          quantity: 2,
          menuItemSnapshot: { name: 'Cancelled Soup', price: 90, gstRate: 0 },
        },
      ],
    };

    let persistedBill = staleBill;
    jest.spyOn(billRepo, 'findByOrderId').mockResolvedValue(staleBill);
    jest.spyOn(orderRepo, 'findById').mockResolvedValue(updatedOrder);
    jest.spyOn(Setting, 'findOne').mockReturnValue({ lean: jest.fn().mockResolvedValue({ value: 50 }) });
    const updateSpy = jest.spyOn(billRepo, 'updateById').mockImplementation(async (_id, update) => {
      persistedBill = { ...staleBill, ...update.$set };
      return persistedBill;
    });
    jest.spyOn(billRepo, 'findById').mockImplementation(async () => persistedBill);

    const synced = await billingService.getBillByOrderId(orderId, branchId);

    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(synced.items).toHaveLength(2);
    expect(synced.items.map((i) => i.name)).toEqual(['Mataka Dahi', 'Lasoon Fry Combo']);
    expect(synced.subtotal).toBe(200);
    expect(synced.discountAmount).toBe(20);
    expect(synced.grandTotal).toBe(180);
  });

  test('getBillByOrderId skips updating an already synchronized unpaid bill or a paid bill', async () => {
    const branchId = '507f1f77bcf86cd799439001';
    const orderId = '507f1f77bcf86cd799439002';

    const syncedBill = {
      _id: '507f1f77bcf86cd799439003',
      branchId,
      orderId: { _id: orderId },
      status: 'unpaid',
      discountType: 'none',
      discountValue: 0,
      discountAmount: 0,
      subtotal: 40,
      totalGst: 0,
      gstBreakdown: [{ rate: 0, taxableAmount: 40, gstAmount: 0 }],
      grandTotal: 40,
      items: [
        {
          menuItemId: '507f1f77bcf86cd799439011',
          name: 'Mataka Dahi',
          quantity: 1,
          unitPrice: 40,
          gstRate: 0,
          lineTotal: 40,
          gstAmount: 0,
        },
      ],
    };

    jest.spyOn(orderRepo, 'findById').mockResolvedValue({
      _id: orderId,
      items: [
        {
          status: 'pending',
          menuItemId: '507f1f77bcf86cd799439011',
          quantity: 1,
          menuItemSnapshot: { name: 'Mataka Dahi', price: 40, gstRate: 0 },
        },
      ],
    });
    jest.spyOn(Setting, 'findOne').mockReturnValue({ lean: jest.fn().mockResolvedValue(null) });
    jest.spyOn(billRepo, 'findByOrderId').mockResolvedValue(syncedBill);
    const updateSpy = jest.spyOn(billRepo, 'updateById').mockResolvedValue(syncedBill);

    const firstResult = await billingService.getBillByOrderId(orderId, branchId);
    expect(firstResult.subtotal).toBe(40);
    expect(updateSpy).not.toHaveBeenCalled();

    jest.spyOn(billRepo, 'findByOrderId').mockResolvedValue({ ...syncedBill, status: 'paid' });
    const paidResult = await billingService.getBillByOrderId(orderId, branchId);
    expect(paidResult.status).toBe('paid');
    expect(updateSpy).not.toHaveBeenCalled();
  });
});
