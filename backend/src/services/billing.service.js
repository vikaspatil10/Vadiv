'use strict';
const billRepo = require('../repositories/bill.repository');
const transactionRepo = require('../repositories/transaction.repository');
const orderRepo = require('../repositories/order.repository');
const tableRepo = require('../repositories/table.repository');
const branchRepo = require('../repositories/branch.repository');
const { generateInvoiceNumber } = require('../utils/invoiceNumber');
const { emitToBranch } = require('../sockets/io');
const { invalidateSummaryCache } = require('./dashboard.service');
const { NotFoundError, ConflictError, ValidationError } = require('../utils/errors');
const Setting = require('../models/Setting');

const computeDiscountAmount = (grossTotal, discountType, discountValue, maxDiscountPct) => {
  if (discountType === 'percentage') {
    const pct = Math.min(Math.max(0, Number(discountValue) || 0), maxDiscountPct);
    return (grossTotal * pct) / 100;
  }
  if (discountType === 'fixed') {
    const maxFixed = (grossTotal * maxDiscountPct) / 100;
    return Math.min(Math.max(0, Number(discountValue) || 0), maxFixed);
  }
  return 0;
};

const generateBill = async ({ orderId, discountType = 'none', discountValue = 0 }, createdBy, branchId, branchCode = '') => {
  const order = await orderRepo.findById(orderId, branchId);
  if (!order) throw new NotFoundError('Order');

  const billableStatuses = ['pending', 'accepted', 'preparing', 'ready', 'served'];
  if (!billableStatuses.includes(order.status)) {
    throw new ConflictError(`Cannot generate bill for an order with status '${order.status}'.`);
  }

  const existing = await billRepo.findByOrderId(orderId, branchId);
  if (existing && existing.status !== 'cancelled') {
    throw new ConflictError('A bill already exists for this order');
  }

  const maxDiscountSetting = await Setting.findOne({ branchId, key: 'maxDiscountPercentage' }).lean();
  const maxDiscountPct = maxDiscountSetting?.value ?? 50;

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

  const gstMap = {};
  billItems.forEach((i) => {
    const key = String(i.gstRate);
    if (!gstMap[key]) gstMap[key] = { rate: i.gstRate, taxableAmount: 0, gstAmount: 0 };
    gstMap[key].taxableAmount += i.lineTotal;
    gstMap[key].gstAmount += i.gstAmount;
  });
  const gstBreakdown = Object.values(gstMap);

  const grossTotal = subtotal + totalGst;
  const discountAmount = computeDiscountAmount(grossTotal, discountType, discountValue, maxDiscountPct);
  const grandTotal = Math.max(0, grossTotal - discountAmount);
  const invoiceNumber = await generateInvoiceNumber(branchId, branchCode);

  const billPayload = {
    branchId,
    invoiceNumber,
    orderId,
    orderType: order.orderType || 'dine_in',
    tableId: order.tableId || null,
    items: billItems,
    subtotal,
    gstBreakdown,
    totalGst,
    discountType,
    discountValue,
    discountAmount,
    grandTotal,
    status: 'unpaid',
    cancellationReason: undefined,
    createdBy,
    updatedBy: createdBy,
  };

  if (existing && existing.status === 'cancelled') {
    await billRepo.updateById(existing._id, { $set: billPayload }, branchId);
    return billRepo.findById(existing._id, branchId);
  }

  const bill = await billRepo.create(billPayload);

  return billRepo.findById(bill._id, branchId);
};

const updateDiscount = async (billId, { discountType = 'none', discountValue = 0 }, updatedBy, branchId) => {
  const bill = await billRepo.findById(billId, branchId);
  if (!bill) throw new NotFoundError('Bill');

  if (bill.status !== 'unpaid') {
    throw new ConflictError(`Cannot update discount for a bill with status '${bill.status}'`);
  }

  const maxDiscountSetting = await Setting.findOne({ branchId, key: 'maxDiscountPercentage' }).lean();
  const maxDiscountPct = maxDiscountSetting?.value ?? 50;

  const grossTotal = (Number(bill.subtotal) || 0) + (Number(bill.totalGst) || 0);
  const cleanValue = discountType === 'none' ? 0 : Math.max(0, Number(discountValue) || 0);
  const discountAmount = computeDiscountAmount(grossTotal, discountType, cleanValue, maxDiscountPct);
  const grandTotal = Math.max(0, grossTotal - discountAmount);

  await billRepo.updateById(
    billId,
    {
      $set: {
        discountType,
        discountValue: cleanValue,
        discountAmount,
        grandTotal,
        updatedBy,
      },
    },
    branchId
  );

  return billRepo.findById(billId, branchId);
};

const recordPayment = async (billId, { transactions }, recordedBy, branchId) => {
  const bill = await billRepo.findById(billId, branchId);
  if (!bill) throw new NotFoundError('Bill');

  if (bill.status !== 'unpaid') {
    throw new ConflictError(`Cannot record payment for a bill with status '${bill.status}'`);
  }

  const txDocs = await Promise.all(
    transactions.map((tx) =>
      transactionRepo.create({
        branchId,
        billId: bill._id,
        method: tx.method,
        amount: tx.amount,
        reference: tx.reference,
        recordedBy,
      })
    )
  );

  const newSum = await transactionRepo.sumByBillId(billId);

  const txIds = txDocs.map((t) => t._id);
  await billRepo.updateById(billId, { $push: { transactions: { $each: txIds } } }, branchId);

  if (newSum + 0.01 >= bill.grandTotal) {
    await billRepo.updateById(billId, { $set: { status: 'paid', updatedBy: recordedBy } }, branchId);

    const orderId = bill.orderId?._id?.toString?.() || bill.orderId?.toString?.() || bill.orderId;
    await orderRepo.updateById(
      orderId,
      { $set: { status: 'completed', completedAt: new Date(), updatedBy: recordedBy } },
      branchId
    );

    const tableId = bill.tableId?._id?.toString?.() || bill.tableId?.toString?.() || bill.tableId || null;
    if (tableId) {
      await tableRepo.updateStatus(tableId, 'available', branchId);
      emitToBranch(branchId, 'table:status_changed', { tableId, status: 'available' });
    }
    invalidateSummaryCache(branchId);
    emitToBranch(branchId, 'order:status_changed', { orderId, status: 'completed', updatedAt: new Date() });
    emitToBranch(branchId, 'billing:completed', { tableId, billId, orderId });
  }

  return billRepo.findById(billId, branchId);
};

const cancelBill = async (billId, { reason }, userId, branchId) => {
  const bill = await billRepo.findById(billId, branchId);
  if (!bill) throw new NotFoundError('Bill');

  if (bill.status !== 'unpaid') {
    throw new ConflictError(`Cannot cancel a bill with status '${bill.status}'`);
  }

  await billRepo.updateById(
    billId,
    { $set: { status: 'cancelled', cancellationReason: reason, updatedBy: userId } },
    branchId
  );

  // Revert order to active KOT state
  const revertedOrderId = bill.orderId?._id?.toString?.() || bill.orderId?.toString?.() || bill.orderId;
  await orderRepo.updateById(
    revertedOrderId,
    { $set: { status: 'pending', updatedBy: userId } },
    branchId
  );
  emitToBranch(branchId, 'order:status_changed', { orderId: revertedOrderId, status: 'pending', updatedAt: new Date() });

  return billRepo.findById(billId, branchId);
};

const refundBill = async (billId, { refundAmount, refundReason }, userId, branchId) => {
  const bill = await billRepo.findById(billId, branchId);
  if (!bill) throw new NotFoundError('Bill');

  if (bill.status !== 'paid') {
    throw new ConflictError(`Cannot refund a bill with status '${bill.status}'`);
  }

  await billRepo.updateById(
    billId,
    {
      $set: {
        status: 'refunded',
        refundAmount,
        refundReason,
        refundedBy: userId,
        refundedAt: new Date(),
        updatedBy: userId,
      },
    },
    branchId
  );

  return billRepo.findById(billId, branchId);
};

const getBillById = async (id, branchId) => {
  const bill = await billRepo.findById(id, branchId);
  if (!bill) throw new NotFoundError('Bill');
  return bill;
};

const getBillByOrderId = async (orderId, branchId) => {
  const bill = await billRepo.findByOrderId(orderId, branchId);
  if (!bill) throw new NotFoundError('Bill');
  return bill;
};

const getReceiptPayload = async (billId, branchId) => {
  const bill = await billRepo.findById(billId, branchId);
  if (!bill) throw new NotFoundError('Bill');

  const [branch, restaurantSetting, footerSetting, currencySetting] = await Promise.all([
    branchRepo.findById(branchId),
    Setting.findOne({ branchId, key: 'restaurantName' }).lean(),
    Setting.findOne({ branchId, key: 'invoiceFooter' }).lean(),
    Setting.findOne({ branchId, key: 'currencySymbol' }).lean(),
  ]);

  return {
    restaurantName: restaurantSetting?.value ?? branch?.name ?? 'Restaurant',
    branchName: branch?.name,
    branchCode: branch?.code,
    branchAddress: branch?.address,
    branchPhone: branch?.phone,
    branchGstNumber: branch?.gstNumber,
    currencySymbol: currencySetting?.value ?? '',
    invoiceFooter: footerSetting?.value ?? 'Thank you for dining with us!',
    invoiceNumber: bill.invoiceNumber,
    orderType: bill.orderType || 'dine_in',
    tableNumber: bill.tableId?.tableNumber || null,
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
  updateDiscount,
  recordPayment,
  cancelBill,
  refundBill,
  getBillById,
  getBillByOrderId,
  getReceiptPayload,
};
