'use strict';
const billRepo = require('../repositories/bill.repository');
const transactionRepo = require('../repositories/transaction.repository');
const orderRepo = require('../repositories/order.repository');
const menuItemRepo = require('../repositories/menuItem.repository');
const tableRepo = require('../repositories/table.repository');
const branchRepo = require('../repositories/branch.repository');
const { generateInvoiceNumber } = require('../utils/invoiceNumber');
const { emitToBranch } = require('../sockets/io');
const { invalidateSummaryCache } = require('./dashboard.service');
const { NotFoundError, ConflictError, ValidationError } = require('../utils/errors');
const Bill = require('../models/Bill');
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

const getMaxDiscountPct = async (branchId) => {
  const maxDiscountSetting = await Setting.findOne({ branchId, key: 'maxDiscountPercentage' }).lean();
  return maxDiscountSetting?.value ?? 50;
};

/**
 * Compute bill line items (merging duplicate menu items by summing quantity),
 * subtotal, GST breakdown, discount, independent parcel charges (parcel orders only), and grand total.
 */
const isParcelOrder = (order, bill = null) =>
  order?.orderType === 'parcel' || bill?.orderType === 'parcel';

const hydrateMissingParcelCharges = async (activeItems, branchId) => {
  const missingIds = [
    ...new Set(
      activeItems
        .filter((i) => !i?.menuItemSnapshot || i.menuItemSnapshot.parcelCharge === undefined || i.menuItemSnapshot.parcelCharge === null)
        .map((i) => i?.menuItemId?._id?.toString?.() || i?.menuItemId?.toString?.())
        .filter(Boolean)
    ),
  ];
  if (missingIds.length === 0) return activeItems;

  const docs = await menuItemRepo.findByIds(missingIds, branchId);
  const chargeMap = new Map(docs.map((d) => [d._id.toString(), Math.max(0, Number(d.parcelCharge) || 0)]));
  return activeItems.map((i) => {
    const snap = i.menuItemSnapshot || {};
    if (snap.parcelCharge !== undefined && snap.parcelCharge !== null) return i;
    const id = i?.menuItemId?._id?.toString?.() || i?.menuItemId?.toString?.();
    if (!id || !chargeMap.has(id)) return i;
    return { ...i, menuItemSnapshot: { ...snap, parcelCharge: chargeMap.get(id) } };
  });
};

const buildBillFinancials = (
  activeItems,
  discountType = 'none',
  discountValue = 0,
  maxDiscountPct = 50,
  orderType = 'dine_in'
) => {
  const mergedMap = new Map();
  let parcelCharges = 0;

  for (const item of activeItems) {
    const snap = item.menuItemSnapshot || {};
    const rawPrice = Number(snap.price) || 0;
    // Default to 'inclusive' when gstType is unset so existing menu prices never get double-charged GST
    const rawGstType = snap.gstType || 'inclusive';
    const rawGstRate = rawGstType === 'none' ? 0 : (Number(snap.gstRate) || 0);
    const quantity = Number(item.quantity) || 0;
    const idKey = item.menuItemId?._id?.toString?.() || item.menuItemId?.toString?.() || '';
    const name = snap.name || 'Item';

    // Parcel container charges are strictly excluded from menu price & GST and apply only on parcel orders
    if (orderType === 'parcel') {
      const unitParcelCharge = Math.max(0, Number(snap.parcelCharge) || 0);
      parcelCharges += unitParcelCharge * quantity;
    }

    // Convert inclusive price to taxable base unit price so Subtotal + GST = exact menu price (never added twice)
    const unitPrice = rawGstType === 'inclusive' && rawGstRate > 0
      ? rawPrice / (1 + rawGstRate)
      : rawPrice;
    const mergeKey = `${idKey || name.trim().toLowerCase()}|${rawPrice}|${rawGstRate}|${rawGstType}`;

    if (mergedMap.has(mergeKey)) {
      const existing = mergedMap.get(mergeKey);
      existing.quantity += quantity;
      existing.lineTotal = existing.unitPrice * existing.quantity;
      existing.gstAmount = existing.lineTotal * existing.gstRate;
    } else {
      const lineTotal = unitPrice * quantity;
      mergedMap.set(mergeKey, {
        menuItemId: item.menuItemId,
        name,
        quantity,
        unitPrice,
        gstRate: rawGstRate,
        lineTotal,
        gstAmount: lineTotal * rawGstRate,
      });
    }
  }

  const items = Array.from(mergedMap.values());

  const subtotal = items.reduce((s, i) => s + i.lineTotal, 0);
  const totalGst = items.reduce((s, i) => s + i.gstAmount, 0);

  const gstMap = {};
  items.forEach((i) => {
    const key = String(i.gstRate);
    if (!gstMap[key]) gstMap[key] = { rate: i.gstRate, taxableAmount: 0, gstAmount: 0 };
    gstMap[key].taxableAmount += i.lineTotal;
    gstMap[key].gstAmount += i.gstAmount;
  });
  const gstBreakdown = Object.values(gstMap);

  const grossTotal = subtotal + totalGst;
  const cleanValue = discountType === 'none' ? 0 : Math.max(0, Number(discountValue) || 0);
  const discountAmount = computeDiscountAmount(grossTotal, discountType, cleanValue, maxDiscountPct);
  const grandTotal = Math.max(0, grossTotal - discountAmount) + parcelCharges;

  return {
    items,
    subtotal,
    gstBreakdown,
    totalGst,
    discountValue: cleanValue,
    discountAmount,
    parcelCharges,
    grandTotal,
  };
};

const serializeBillItemsSignature = (items = []) =>
  JSON.stringify(
    items.map((i) => ({
      id: i.menuItemId?._id?.toString?.() || i.menuItemId?.toString?.() || String(i.menuItemId || ''),
      name: i.name,
      qty: Number(i.quantity) || 0,
      price: Number(i.unitPrice) || 0,
      gst: Number(i.gstRate) || 0,
    }))
  );

/**
 * Keep an existing bill synchronized when items on its parent order change.
 * Set includePaid = true when an admin edits a completed/paid order.
 */
const syncUnpaidBill = async (bill, order = null, updatedBy = null, branchId = null, options = {}) => {
  const { includePaid = false } = options;
  if (!bill || bill.status === 'cancelled') return bill;
  if (!includePaid && bill.status !== 'unpaid') return bill;

  const effectiveBranchId =
    branchId || bill.branchId?._id?.toString?.() || bill.branchId?.toString?.() || bill.branchId;
  const resolvedOrderId = bill.orderId?._id?.toString?.() || bill.orderId?.toString?.() || bill.orderId;
  if (!resolvedOrderId) return bill;

  const sourceOrder = order || (await orderRepo.findById(resolvedOrderId, effectiveBranchId));
  if (!sourceOrder) return bill;

  const activeItems = (Array.isArray(sourceOrder.items) ? sourceOrder.items : []).filter(
    (i) => i && i.status !== 'cancelled'
  );
  if (activeItems.length === 0) return bill;

  const maxDiscountPct = await getMaxDiscountPct(effectiveBranchId);
  const orderType = isParcelOrder(sourceOrder, bill) ? 'parcel' : (sourceOrder.orderType || bill.orderType || 'dine_in');
  const hydratedItems = orderType === 'parcel'
    ? await hydrateMissingParcelCharges(activeItems, effectiveBranchId)
    : activeItems;
  const financials = buildBillFinancials(
    hydratedItems,
    bill.discountType || 'none',
    bill.discountValue || 0,
    maxDiscountPct,
    orderType
  );

  const isSynced =
    serializeBillItemsSignature(bill.items) === serializeBillItemsSignature(financials.items) &&
    Number(bill.subtotal) === financials.subtotal &&
    Number(bill.totalGst) === financials.totalGst &&
    Number(bill.discountAmount) === financials.discountAmount &&
    Number(bill.parcelCharges || 0) === financials.parcelCharges &&
    Number(bill.grandTotal) === financials.grandTotal;

  if (isSynced) return bill;

  const updateSet = {
    items: financials.items,
    subtotal: financials.subtotal,
    gstBreakdown: financials.gstBreakdown,
    totalGst: financials.totalGst,
    discountValue: financials.discountValue,
    discountAmount: financials.discountAmount,
    parcelCharges: financials.parcelCharges,
    grandTotal: financials.grandTotal,
  };
  if (updatedBy) updateSet.updatedBy = updatedBy;

  await billRepo.updateById(bill._id, { $set: updateSet }, effectiveBranchId);
  return billRepo.findById(bill._id, effectiveBranchId);
};

const syncUnpaidBillForOrderId = async (orderId, updatedBy, branchId, order = null, options = {}) => {
  const { includePaid = false } = options;
  const existing = await billRepo.findByOrderId(orderId, branchId);
  if (!existing || existing.status === 'cancelled') return null;
  if (!includePaid && existing.status !== 'unpaid') return null;
  return syncUnpaidBill(existing, order, updatedBy, branchId, options);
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

  const maxDiscountPct = await getMaxDiscountPct(branchId);

  const activeItems = (Array.isArray(order.items) ? order.items : []).filter((i) => i && i.status !== 'cancelled');
  if (activeItems.length === 0) {
    throw new ValidationError('Order has no active items to bill', []);
  }

  const resolvedOrderType = isParcelOrder(order) ? 'parcel' : (order.orderType || 'dine_in');
  const hydratedItems = resolvedOrderType === 'parcel'
    ? await hydrateMissingParcelCharges(activeItems, branchId)
    : activeItems;
  const financials = buildBillFinancials(
    hydratedItems,
    discountType,
    discountValue,
    maxDiscountPct,
    resolvedOrderType
  );
  const invoiceNumber = await generateInvoiceNumber(branchId, branchCode);

  const billPayload = {
    branchId,
    invoiceNumber,
    orderId,
    orderType: resolvedOrderType,
    tableId: order.tableId || null,
    items: financials.items,
    subtotal: financials.subtotal,
    gstBreakdown: financials.gstBreakdown,
    totalGst: financials.totalGst,
    discountType,
    discountValue: financials.discountValue,
    discountAmount: financials.discountAmount,
    parcelCharges: financials.parcelCharges,
    grandTotal: financials.grandTotal,
    status: 'unpaid',
    cancellationReason: undefined,
    createdBy,
    updatedBy: createdBy,
  };

  if (existing && existing.status === 'cancelled') {
    const cleanPayload = { ...billPayload };
    delete cleanPayload.cancellationReason;
    await billRepo.updateById(
      existing._id,
      { $set: cleanPayload, $unset: { cancellationReason: '' } },
      branchId
    );
    return billRepo.findById(existing._id, branchId);
  }

  const bill = await billRepo.create(billPayload);

  return billRepo.findById(bill._id, branchId);
};

const updateDiscount = async (billId, { discountType = 'none', discountValue = 0 }, updatedBy, branchId) => {
  const existingBill = await billRepo.findById(billId, branchId);
  if (!existingBill) throw new NotFoundError('Bill');

  if (existingBill.status !== 'unpaid') {
    throw new ConflictError(`Cannot update discount for a bill with status '${existingBill.status}'`);
  }

  const bill = await syncUnpaidBill(existingBill, null, updatedBy, branchId);
  const maxDiscountPct = await getMaxDiscountPct(branchId);

  const grossTotal = (Number(bill.subtotal) || 0) + (Number(bill.totalGst) || 0);
  const cleanValue = discountType === 'none' ? 0 : Math.max(0, Number(discountValue) || 0);
  const discountAmount = computeDiscountAmount(grossTotal, discountType, cleanValue, maxDiscountPct);
  const parcelCharges = Number(bill.parcelCharges) || 0;
  const grandTotal = Math.max(0, grossTotal - discountAmount) + parcelCharges;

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
  const existingBill = await billRepo.findById(billId, branchId);
  if (!existingBill) throw new NotFoundError('Bill');

  if (existingBill.status !== 'unpaid') {
    throw new ConflictError(`Cannot record payment for a bill with status '${existingBill.status}'`);
  }

  const OrderChangeRequest = require('../models/OrderChangeRequest');
  const resolvedOrderIdForCheck =
    existingBill.orderId?._id?.toString?.() || existingBill.orderId?.toString?.() || existingBill.orderId;
  if (resolvedOrderIdForCheck) {
    const pendingCount = await OrderChangeRequest.countDocuments({
      branchId,
      orderId: resolvedOrderIdForCheck,
      status: 'pending',
    });
    if (pendingCount > 0) {
      throw new ConflictError('Cannot collect payment while a waiter change request is pending Admin approval or rejection');
    }
  }

  const bill = await syncUnpaidBill(existingBill, null, recordedBy, branchId);

  const txDocs = await Promise.all(
    transactions.map((tx) =>
      transactionRepo.create({
        branchId,
        billId: bill._id,
        method: tx.method,
        amount: tx.amount,
        ...(tx.reference ? { reference: tx.reference } : {}),
        recordedBy,
      })
    )
  );

  const newSum = await transactionRepo.sumByBillId(billId);

  const txIds = txDocs.map((t) => t._id);
  await billRepo.updateById(billId, { $push: { transactions: { $each: txIds } } }, branchId);

  if (newSum + 0.01 >= bill.grandTotal) {
    const transitioned = await Bill.findOneAndUpdate(
      { _id: billId, branchId, status: 'unpaid' },
      { $set: { status: 'paid', updatedBy: recordedBy } },
      { new: true }
    );
    if (!transitioned) {
      return billRepo.findById(billId, branchId);
    }

    const orderId = bill.orderId?._id?.toString?.() || bill.orderId?.toString?.() || bill.orderId;
    const completedAt = new Date();
    const orderCreatedAt = bill.orderId?.createdAt ? new Date(bill.orderId.createdAt).getTime() : NaN;
    let occupiedDurationMs;
    if (!Number.isNaN(orderCreatedAt)) {
      occupiedDurationMs = Math.max(0, completedAt.getTime() - orderCreatedAt);
    } else {
      const parentOrder = await orderRepo.findById(orderId, branchId);
      if (parentOrder?.createdAt) {
        occupiedDurationMs = Math.max(0, completedAt.getTime() - new Date(parentOrder.createdAt).getTime());
      }
    }
    const orderCompleteSet = { status: 'completed', completedAt, updatedBy: recordedBy };
    if (typeof occupiedDurationMs === 'number') {
      orderCompleteSet.occupiedDurationMs = occupiedDurationMs;
    }
    await orderRepo.updateById(
      orderId,
      {
        $set: orderCompleteSet,
        $unset: { idempotencyKey: '' },
      },
      branchId
    );

    const tableId = bill.tableId?._id?.toString?.() || bill.tableId?.toString?.() || bill.tableId || null;
    if (tableId) {
      const activeOrders = await orderRepo.findActiveByTableId(tableId, branchId);
      if (!activeOrders || activeOrders.length === 0) {
        await tableRepo.updateStatus(tableId, 'available', branchId);
        emitToBranch(branchId, 'table:status_changed', { tableId, status: 'available' });
      }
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

  const existingTxCount = Array.isArray(bill.transactions) ? bill.transactions.length : 0;
  if (existingTxCount > 0) {
    throw new ConflictError('Cannot cancel a bill that already has recorded payment transactions');
  }

  await billRepo.updateById(
    billId,
    { $set: { status: 'cancelled', cancellationReason: reason, updatedBy: userId } },
    branchId
  );

  // Only reopen completed orders; do not regress already-accepted/preparing/ready/served orders back to pending
  const revertedOrderId = bill.orderId?._id?.toString?.() || bill.orderId?.toString?.() || bill.orderId;
  const order = revertedOrderId ? await orderRepo.findById(revertedOrderId, branchId) : null;
  if (order && order.status === 'completed') {
    await orderRepo.updateById(
      revertedOrderId,
      { $set: { status: 'served', updatedBy: userId } },
      branchId
    );
    emitToBranch(branchId, 'order:status_changed', { orderId: revertedOrderId, status: 'served', updatedAt: new Date() });
  }

  return billRepo.findById(billId, branchId);
};

const refundBill = async (billId, { refundAmount, refundReason }, userId, branchId) => {
  const bill = await billRepo.findById(billId, branchId);
  if (!bill) throw new NotFoundError('Bill');

  if (bill.status !== 'paid') {
    throw new ConflictError(`Cannot refund a bill with status '${bill.status}'`);
  }

  const amount = Number(refundAmount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > Number(bill.grandTotal) + 0.01) {
    throw new ValidationError('Refund amount must be positive and cannot exceed the bill grand total', [
      { field: 'refundAmount', message: `Refund cannot exceed ${bill.grandTotal}`, code: 'INVALID_REFUND_AMOUNT' },
    ]);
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
  return syncUnpaidBill(bill, null, null, branchId);
};

const getBillByOrderId = async (orderId, branchId) => {
  const bill = await billRepo.findByOrderId(orderId, branchId);
  if (!bill) throw new NotFoundError('Bill');
  return syncUnpaidBill(bill, null, null, branchId);
};

const getReceiptPayload = async (billId, branchId) => {
  const bill = await getBillById(billId, branchId);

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
    parcelCharges: Number(bill.parcelCharges) || 0,
    grandTotal: bill.grandTotal,
    status: bill.status,
    transactions: bill.transactions,
    createdAt: bill.createdAt,
  };
};

module.exports = {
  buildBillFinancials,
  syncUnpaidBill,
  syncUnpaidBillForOrderId,
  generateBill,
  updateDiscount,
  recordPayment,
  cancelBill,
  refundBill,
  getBillById,
  getBillByOrderId,
  getReceiptPayload,
};
