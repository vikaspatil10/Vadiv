'use strict';
const billRepo = require('../repositories/bill.repository');
const transactionRepo = require('../repositories/transaction.repository');
const orderRepo = require('../repositories/order.repository');
const tableRepo = require('../repositories/table.repository');
const { generateInvoiceNumber } = require('../utils/invoiceNumber');
const { getIO } = require('../sockets/io');
const { NotFoundError, ConflictError, ValidationError } = require('../utils/errors');
const Setting = require('../models/Setting');

const emitEvent = (event, payload) => {
  const io = getIO();
  if (io) io.emit(event, payload);
};

// ─── Generate Bill ────────────────────────────────────────────────────────────

/**
 * Generate a bill for a served order. Requirements: 13.1–13.6
 */
const generateBill = async ({ orderId, discountType = 'none', discountValue = 0 }, createdBy) => {
  const order = await orderRepo.findById(orderId);
  if (!order) throw new NotFoundError('Order');

  if (order.status !== 'served') {
    throw new ConflictError(`Cannot generate bill for an order with status '${order.status}'. Order must be 'served'.`);
  }

  // Check if bill already exists
  const existing = await billRepo.findByOrderId(orderId);
  if (existing && existing.status !== 'cancelled') {
    throw new ConflictError('A bill already exists for this order');
  }

  // Get max discount setting
  const maxDiscountSetting = await Setting.findOne({ key: 'maxDiscountPercentage' }).lean();
  const maxDiscountPct = maxDiscountSetting?.value ?? 50;

  // Compute line items from order items
  const activeItems = (Array.isArray(order.items) ? order.items : []).filter((i) => i && i.status !== 'cancelled');
  if (activeItems.length === 0) {
    throw new ValidationError('Order has no active items to bill', []);
  }

  const billItems = activeItems.map((item) => {
    const snap = item.menuItemSnapshot;
    const lineTotal = snap.price * item.quantity;
    const gstAmount = lineTotal * snap.gstRate;
    return {
      menuItemId: item.menuItemId,
      name: snap.name,
      quantity: item.quantity,
      unitPrice: snap.price,
      gstRate: snap.gstRate,
      lineTotal,
      gstAmount,
    };
  });

  const subtotal = billItems.reduce((s, i) => s + i.lineTotal, 0);
  const totalGst = billItems.reduce((s, i) => s + i.gstAmount, 0);

  // GST breakdown by rate
  const gstMap = {};
  billItems.forEach((i) => {
    const key = String(i.gstRate);
    if (!gstMap[key]) gstMap[key] = { rate: i.gstRate, taxableAmount: 0, gstAmount: 0 };
    gstMap[key].taxableAmount += i.lineTotal;
    gstMap[key].gstAmount += i.gstAmount;
  });
  const gstBreakdown = Object.values(gstMap);

  // Compute discount
  const grossTotal = subtotal + totalGst;
  let discountAmount = 0;
  if (discountType === 'percentage') {
    const pct = Math.min(discountValue, maxDiscountPct);
    discountAmount = (grossTotal * pct) / 100;
  } else if (discountType === 'fixed') {
    const maxFixed = (grossTotal * maxDiscountPct) / 100;
    discountAmount = Math.min(discountValue, maxFixed);
  }

  const grandTotal = Math.max(0, grossTotal - discountAmount);
  const invoiceNumber = await generateInvoiceNumber();

  const bill = await billRepo.create({
    invoiceNumber,
    orderId,
    tableId: order.tableId,
    items: billItems,
    subtotal,
    gstBreakdown,
    totalGst,
    discountType,
    discountValue,
    discountAmount,
    grandTotal,
    status: 'unpaid',
    createdBy,
  });

  return billRepo.findById(bill._id);
};

// ─── Record Payment ───────────────────────────────────────────────────────────

/**
 * Record one or more payment transactions. Requirements: 14.1–14.6
 */
const recordPayment = async (billId, { transactions }, recordedBy) => {
  const bill = await billRepo.findById(billId);
  if (!bill) throw new NotFoundError('Bill');

  if (bill.status !== 'unpaid') {
    throw new ConflictError(`Cannot record payment for a bill with status '${bill.status}'`);
  }

  // Create transaction records
  const txDocs = await Promise.all(
    transactions.map((tx) =>
      transactionRepo.create({ billId: bill._id, method: tx.method, amount: tx.amount, reference: tx.reference, recordedBy })
    )
  );

  // Sum all persisted transactions exactly once.
  const newSum = await transactionRepo.sumByBillId(billId);

  const txIds = txDocs.map((t) => t._id);
  await billRepo.updateById(billId, { $push: { transactions: { $each: txIds } } });

  // Mark paid once collected payments cover the bill total.
  if (newSum + 0.01 >= bill.grandTotal) {
    await billRepo.updateById(billId, { $set: { status: 'paid', updatedBy: recordedBy } });

    // Update order to completed
    const orderId = bill.orderId?._id?.toString?.() || bill.orderId?.toString?.() || bill.orderId;
    await orderRepo.updateById(orderId, {
      $set: { status: 'completed', completedAt: new Date(), updatedBy: recordedBy },
    });

    // Update table to available
    const tableId = bill.tableId?._id?.toString?.() || bill.tableId?.toString?.() || bill.tableId;
    await tableRepo.updateStatus(tableId, 'available');
    emitEvent('table:status_changed', { tableId, status: 'available' });
    emitEvent('billing:completed', { tableId, billId });
  }

  return billRepo.findById(billId);
};

// ─── Cancel Bill ──────────────────────────────────────────────────────────────

const cancelBill = async (billId, { reason }, userId) => {
  const bill = await billRepo.findById(billId);
  if (!bill) throw new NotFoundError('Bill');

  if (bill.status !== 'unpaid') {
    throw new ConflictError(`Cannot cancel a bill with status '${bill.status}'`);
  }

  await billRepo.updateById(billId, {
    $set: { status: 'cancelled', cancellationReason: reason, updatedBy: userId },
  });

  // Revert order to served (Req 15.4)
  await orderRepo.updateById(bill.orderId._id || bill.orderId, {
    $set: { status: 'served', updatedBy: userId },
  });

  return billRepo.findById(billId);
};

// ─── Refund Bill ──────────────────────────────────────────────────────────────

const refundBill = async (billId, { refundAmount, refundReason }, userId) => {
  const bill = await billRepo.findById(billId);
  if (!bill) throw new NotFoundError('Bill');

  if (bill.status !== 'paid') {
    throw new ConflictError(`Cannot refund a bill with status '${bill.status}'`);
  }

  await billRepo.updateById(billId, {
    $set: {
      status: 'refunded',
      refundAmount,
      refundReason,
      refundedBy: userId,
      refundedAt: new Date(),
      updatedBy: userId,
    },
  });

  return billRepo.findById(billId);
};

// ─── Get Bill ─────────────────────────────────────────────────────────────────

const getBillById = async (id) => {
  const bill = await billRepo.findById(id);
  if (!bill) throw new NotFoundError('Bill');
  return bill;
};

const getBillByOrderId = async (orderId) => {
  const bill = await billRepo.findByOrderId(orderId);
  if (!bill) throw new NotFoundError('Bill');
  return bill;
};

// ─── Receipt Payload ──────────────────────────────────────────────────────────

const getReceiptPayload = async (billId) => {
  const bill = await billRepo.findById(billId);
  if (!bill) throw new NotFoundError('Bill');

  const restaurantSetting = await Setting.findOne({ key: 'restaurantName' }).lean();
  const footerSetting = await Setting.findOne({ key: 'invoiceFooter' }).lean();
  const currencySetting = await Setting.findOne({ key: 'currencySymbol' }).lean();

  return {
    restaurantName: restaurantSetting?.value ?? 'Restaurant',
    currencySymbol: currencySetting?.value ?? '₹',
    invoiceFooter: footerSetting?.value ?? 'Thank you for dining with us!',
    invoiceNumber: bill.invoiceNumber,
    tableNumber: bill.tableId?.tableNumber,
    orderNumber: bill.orderId?.orderNumber,
    items: bill.items,
    subtotal: bill.subtotal,
    gstBreakdown: bill.gstBreakdown,
    totalGst: bill.totalGst,
    discountType: bill.discountType,
    discountValue: bill.discountValue,
    discountAmount: bill.discountAmount,
    grandTotal: bill.grandTotal,
    status: bill.status,
    transactions: bill.transactions,
    createdAt: bill.createdAt,
  };
};

module.exports = {
  generateBill,
  recordPayment,
  cancelBill,
  refundBill,
  getBillById,
  getBillByOrderId,
  getReceiptPayload,
};
