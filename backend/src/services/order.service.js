'use strict';
const mongoose = require('mongoose');
const orderRepo = require('../repositories/order.repository');
const menuItemRepo = require('../repositories/menuItem.repository');
const tableRepo = require('../repositories/table.repository');
const { generateOrderNumber } = require('../utils/orderNumber');
const { emitToBranch } = require('../sockets/io');
const { invalidateSummaryCache } = require('./dashboard.service');
const billingService = require('./billing.service');
const { VALID_TRANSITIONS } = require('../config/constants');
const { NotFoundError, ConflictError, ValidationError, AuthorizationError } = require('../utils/errors');
const { parsePagination } = require('../utils/pagination');

const getTableId = (table) => (table ? (table._id || table).toString() : null);

const populateAndReturn = (id, branchId) => orderRepo.findById(id, branchId);

/**
 * Fetch and validate requested menu items in one batched query.
 */
const resolveMenuItemsMap = async (items, branchId) => {
  const uniqueIds = [...new Set(items.map((i) => String(i.menuItemId)))];
  const docs = await menuItemRepo.findByIds(uniqueIds, branchId);
  const map = new Map(docs.map((doc) => [doc._id.toString(), doc]));

  const invalid = items.some((i) => {
    const found = map.get(String(i.menuItemId));
    return !found || !found.available;
  });
  if (invalid) {
    throw new ValidationError('Some menu items are unavailable or do not exist in this branch', [
      { field: 'items', message: 'One or more items are unavailable', code: 'ITEM_UNAVAILABLE' },
    ]);
  }
  return map;
};

const buildEmbeddedOrderItems = (items, menuMap) =>
  items.map((item) => {
    const menuItem = menuMap.get(String(item.menuItemId));
    const entry = {
      _id: new mongoose.Types.ObjectId(),
      menuItemId: item.menuItemId,
      menuItemSnapshot: {
        name: menuItem.name,
        price: menuItem.price,
        gstRate: menuItem.gstType === 'none' ? 0 : menuItem.gstRate,
        gstType: menuItem.gstType || 'inclusive',
        parcelCharge: Number(menuItem.parcelCharge) || 0,
        foodType: menuItem.foodType,
      },
      quantity: item.quantity,
      status: 'pending',
    };
    const note = typeof item.specialInstructions === 'string' ? item.specialInstructions.trim() : '';
    if (note) entry.specialInstructions = note;
    return entry;
  });

const createOrder = async ({ orderType = 'dine_in', tableId, shareTable = false, shareLabel = '', items, idempotencyKey }, waiterId, branchId, branchCode = '') => {
  if (idempotencyKey) {
    const existing = await orderRepo.findByIdempotencyKey(idempotencyKey, branchId);
    if (existing) return populateAndReturn(existing._id, branchId);
  }

  let resolvedTableId = null;
  let resolvedShareLabel = '';
  if (orderType === 'dine_in') {
    if (!tableId) {
      throw new ValidationError('Table ID is required for dine-in orders', [
        { field: 'tableId', message: 'Table ID is required for dine-in orders', code: 'TABLE_REQUIRED' },
      ]);
    }
    const [table, activeOrders] = await Promise.all([
      tableRepo.findById(tableId, branchId),
      orderRepo.findActiveByTableId(tableId, branchId),
    ]);
    if (!table) throw new NotFoundError('Table');
    resolvedTableId = tableId;

    const activeList = Array.isArray(activeOrders) ? activeOrders : (activeOrders ? [activeOrders] : []);
    const activeOrder = activeList[0] || null;
    if (activeOrder && !shareTable) {
      return addItemsToOrder(activeOrder._id, { items }, waiterId, branchId);
    }

    if (shareTable && activeList.length > 0) {
      const cleanLabel = typeof shareLabel === 'string' ? shareLabel.trim() : '';
      resolvedShareLabel = cleanLabel || `Share ${activeList.length + 1}`;
    } else if (typeof shareLabel === 'string' && shareLabel.trim()) {
      resolvedShareLabel = shareLabel.trim();
    }
  }

  const [menuMap, orderNumber] = await Promise.all([
    resolveMenuItemsMap(items, branchId),
    generateOrderNumber(branchId, branchCode),
  ]);

  const orderId = new mongoose.Types.ObjectId();
  const embeddedItems = buildEmbeddedOrderItems(items, menuMap);

  const tasks = [
    orderRepo.create({
      _id: orderId,
      branchId,
      orderNumber,
      orderType,
      tableId: resolvedTableId,
      ...(resolvedShareLabel ? { shareLabel: resolvedShareLabel } : {}),
      waiterId,
      status: 'pending',
      items: embeddedItems,
      idempotencyKey: idempotencyKey || undefined,
    }),
  ];

  if (resolvedTableId) {
    tasks.push(tableRepo.updateStatus(resolvedTableId, 'occupied', branchId));
  }

  await Promise.all(tasks);

  if (resolvedTableId) {
    emitToBranch(branchId, 'table:status_changed', { tableId: resolvedTableId, status: 'occupied' });
  }

  const populated = await populateAndReturn(orderId, branchId);
  invalidateSummaryCache(branchId);
  emitToBranch(branchId, 'order:new', { order: populated });

  return populated;
};

const isAdminRole = (role) => ['admin', 'super_admin'].includes(String(role || '').toLowerCase());

const addItemsToOrder = async (orderId, { items }, userId, branchId, userRole = '') => {
  const order = await orderRepo.findById(orderId, branchId);
  if (!order) throw new NotFoundError('Order');

  const isAdmin = isAdminRole(userRole);
  const allowedStatuses = isAdmin
    ? ['pending', 'accepted', 'preparing', 'ready', 'served', 'completed']
    : ['pending', 'accepted', 'preparing', 'ready', 'served'];
  if (!allowedStatuses.includes(order.status)) {
    throw new ConflictError(`Cannot add items to an order with status '${order.status}'`);
  }

  const menuMap = await resolveMenuItemsMap(items, branchId);
  const embeddedItems = buildEmbeddedOrderItems(items, menuMap);

  const runningStatus = order.status === 'served' ? 'pending' : order.status;
  await orderRepo.updateById(
    orderId,
    {
      $push: { items: { $each: embeddedItems } },
      $set: { status: runningStatus, updatedBy: userId },
    },
    branchId
  );

  if (order.status === 'served') {
    const tableId = getTableId(order.tableId);
    if (tableId) {
      await tableRepo.updateStatus(tableId, 'occupied', branchId);
      emitToBranch(branchId, 'table:status_changed', { tableId, status: 'occupied' });
    }
  }

  const populated = await populateAndReturn(orderId, branchId);
  await billingService.syncUnpaidBillForOrderId(orderId, userId, branchId, populated, {
    includePaid: isAdmin && order.status === 'completed',
  });
  invalidateSummaryCache(branchId);
  emitToBranch(branchId, 'order:updated', { orderId, changes: populated });
  return populated;
};

const findOrderItemOrThrow = (order, itemId) => {
  const item = (order.items || []).find((i) => i?._id?.toString() === String(itemId));
  if (!item) throw new NotFoundError('Order item');
  return item;
};

const updateOrderItemQuantity = async (orderId, itemId, { quantity }, userId, branchId, userRole = '') => {
  const order = await orderRepo.findById(orderId, branchId);
  if (!order) throw new NotFoundError('Order');

  const isAdmin = isAdminRole(userRole);
  if (!isAdmin && String(userRole || '').toLowerCase() === 'waiter') {
    throw new AuthorizationError('Waiters cannot modify items after an order is saved. Please ask an Admin to make this change.');
  }
  if (order.status === 'cancelled') {
    throw new ConflictError('Cannot modify items on a cancelled order');
  }
  if (!isAdmin && order.status === 'completed') {
    throw new ConflictError('Cannot modify items on a completed order');
  }
  const item = findOrderItemOrThrow(order, itemId);
  if (!isAdmin && item.status !== 'pending') {
    throw new ConflictError('Cannot update quantity of an item that has already been accepted');
  }

  await orderRepo.updateEmbeddedItem(orderId, itemId, { 'items.$.quantity': quantity, updatedBy: userId }, branchId);

  const populated = await populateAndReturn(orderId, branchId);
  await billingService.syncUnpaidBillForOrderId(orderId, userId, branchId, populated, {
    includePaid: isAdmin && order.status === 'completed',
  });
  emitToBranch(branchId, 'order:updated', { orderId, changes: populated });
  return populated;
};

const cancelOrderItem = async (orderId, itemId, userId, branchId, userRole = '') => {
  const order = await orderRepo.findById(orderId, branchId);
  if (!order) throw new NotFoundError('Order');

  const isAdmin = isAdminRole(userRole);
  if (!isAdmin && String(userRole || '').toLowerCase() === 'waiter') {
    throw new AuthorizationError('Waiters cannot cancel items after an order is saved. Please ask an Admin to make this change.');
  }
  if (order.status === 'cancelled') {
    throw new ConflictError('Cannot cancel items on a cancelled order');
  }
  if (!isAdmin && order.status === 'completed') {
    throw new ConflictError('Cannot cancel items on a completed order');
  }
  const item = findOrderItemOrThrow(order, itemId);
  if (!isAdmin && item.status !== 'pending') {
    throw new ConflictError('Can only cancel items with status pending');
  }

  await orderRepo.updateEmbeddedItem(orderId, itemId, { 'items.$.status': 'cancelled', updatedBy: userId }, branchId);

  const populated = await populateAndReturn(orderId, branchId);
  await billingService.syncUnpaidBillForOrderId(orderId, userId, branchId, populated, {
    includePaid: isAdmin && order.status === 'completed',
  });
  emitToBranch(branchId, 'order:item_cancelled', { orderId, itemId, status: 'cancelled' });
  emitToBranch(branchId, 'order:updated', { orderId, changes: populated });

  return populated;
};

const updateOrderStatus = async (orderId, { status: newStatus, reason }, userId, branchId) => {
  const order = await orderRepo.findById(orderId, branchId);
  if (!order) throw new NotFoundError('Order');

  const validNext = VALID_TRANSITIONS[order.status] || [];
  if (!validNext.includes(newStatus)) {
    throw new ValidationError(
      `Invalid status transition from '${order.status}' to '${newStatus}'`,
      [{ field: 'status', message: `Valid transitions from '${order.status}': ${validNext.join(', ') || 'none'}`, code: 'INVALID_TRANSITION' }]
    );
  }

  const updateFields = { status: newStatus, updatedBy: userId };
  const updateOp = { $set: updateFields };
  if (newStatus === 'completed') {
    const completedAt = new Date();
    updateFields.completedAt = completedAt;
    if (order.createdAt) {
      updateFields.occupiedDurationMs = Math.max(0, completedAt.getTime() - new Date(order.createdAt).getTime());
    }
    updateOp.$unset = { idempotencyKey: '' };
  }
  if (newStatus === 'cancelled') {
    const cancelledAt = new Date();
    updateFields.cancelledAt = cancelledAt;
    updateFields.cancelledBy = userId;
    if (order.createdAt) {
      updateFields.occupiedDurationMs = Math.max(0, cancelledAt.getTime() - new Date(order.createdAt).getTime());
    }
    if (reason) updateFields.cancellationReason = reason;
    updateOp.$unset = { idempotencyKey: '' };
  }

  await orderRepo.updateById(orderId, updateOp, branchId);

  if (newStatus === 'cancelled') {
    const tableId = getTableId(order.tableId);
    if (tableId) {
      const activeOrders = await orderRepo.findActiveByTableId(tableId, branchId);
      if (activeOrders.length === 0) {
        await tableRepo.updateStatus(tableId, 'available', branchId);
        emitToBranch(branchId, 'table:status_changed', { tableId, status: 'available' });
      }
    }
  }

  const populated = await populateAndReturn(orderId, branchId);
  invalidateSummaryCache(branchId);
  emitToBranch(branchId, 'order:status_changed', { orderId, status: newStatus, updatedAt: new Date() });
  return populated;
};

const splitOrder = async (orderId, { itemIds }, userId, branchId, branchCode = '') => {
  const order = await orderRepo.findById(orderId, branchId);
  if (!order) throw new NotFoundError('Order');

  if (!['pending', 'accepted'].includes(order.status)) {
    throw new ConflictError(`Cannot split an order with status '${order.status}'`);
  }

  const orderItems = Array.isArray(order.items) ? order.items : [];
  const orderItemIds = orderItems.map((i) => i._id.toString());
  const invalid = itemIds.filter((id) => !orderItemIds.includes(id));
  if (invalid.length > 0) {
    throw new ValidationError('Some item IDs do not belong to this order', [
      { field: 'itemIds', message: 'Invalid item IDs', code: 'INVALID_ITEMS' },
    ]);
  }

  const splitSet = new Set(itemIds.map(String));
  const splitItems = orderItems.filter((i) => splitSet.has(i._id.toString()));
  const remainingItems = orderItems.filter((i) => !splitSet.has(i._id.toString()));

  if (remainingItems.length === 0) {
    throw new ValidationError('Cannot split all items out of an order; at least one item must remain', [
      { field: 'itemIds', message: 'At least one item must remain on the original order', code: 'EMPTY_REMAINING_ORDER' },
    ]);
  }

  const newOrderNumber = await generateOrderNumber(branchId, branchCode);
  const newOrder = await orderRepo.create({
    branchId,
    orderNumber: newOrderNumber,
    orderType: order.orderType || 'dine_in',
    tableId: order.tableId || null,
    waiterId: order.waiterId,
    status: 'pending',
    items: splitItems,
    parentOrderId: order._id,
  });
  await orderRepo.updateById(orderId, { $set: { items: remainingItems, updatedBy: userId } }, branchId);

  const [updatedParent, updatedChild] = await Promise.all([
    populateAndReturn(orderId, branchId),
    populateAndReturn(newOrder._id, branchId),
  ]);
  await billingService.syncUnpaidBillForOrderId(orderId, userId, branchId, updatedParent);

  emitToBranch(branchId, 'order:new', { order: updatedChild });
  emitToBranch(branchId, 'order:updated', { orderId, changes: updatedParent });
  emitToBranch(branchId, 'order:split', { originalOrderId: orderId, newOrderId: newOrder._id.toString() });

  return { originalOrder: updatedParent, newOrder: updatedChild };
};

const cancelOrder = async (orderId, { reason }, userId, userRole, branchId) => {
  if (String(userRole || '').toLowerCase() === 'waiter') {
    throw new AuthorizationError('Waiters cannot cancel saved orders. Please ask an Admin to cancel this order.');
  }
  const order = await orderRepo.findById(orderId, branchId);
  if (!order) throw new NotFoundError('Order');

  const cancellableStatuses = ['pending', 'accepted', 'preparing', 'ready', 'served'];
  if (!cancellableStatuses.includes(order.status)) {
    throw new ConflictError(`Cannot cancel an order with status '${order.status}'`);
  }

  const cancelledAt = new Date();
  const cancelSet = {
    status: 'cancelled',
    cancelledAt,
    cancelledBy: userId,
    cancellationReason: reason,
    updatedBy: userId,
  };
  if (order.createdAt) {
    cancelSet.occupiedDurationMs = Math.max(0, cancelledAt.getTime() - new Date(order.createdAt).getTime());
  }
  await orderRepo.updateById(
    orderId,
    {
      $set: cancelSet,
      $unset: { idempotencyKey: '' },
    },
    branchId
  );

  const tableId = getTableId(order.tableId);
  if (tableId) {
    const activeOrders = await orderRepo.findActiveByTableId(tableId, branchId);
    if (activeOrders.length === 0) {
      await tableRepo.updateStatus(tableId, 'available', branchId);
      emitToBranch(branchId, 'table:status_changed', { tableId, status: 'available' });
    }
  }

  const populated = await populateAndReturn(orderId, branchId);
  invalidateSummaryCache(branchId);
  emitToBranch(branchId, 'order:cancelled', { orderId, tableId, reason });
  return populated;
};

const listOrders = async (query, branchId) => {
  const { page, pageSize, skip } = parsePagination(query);
  const { orderType, tableId, status, waiterId, from, to } = query;
  const { orders, total } = await orderRepo.findAll({ branchId, orderType, tableId, status, waiterId, from, to, skip, pageSize });
  return { orders, page, pageSize, total };
};

const getOrderById = async (id, branchId) => {
  const order = await orderRepo.findById(id, branchId);
  if (!order) throw new NotFoundError('Order');
  return order;
};

const getActiveOrders = (branchId) => orderRepo.findActiveOrders(branchId);

module.exports = {
  createOrder,
  addItemsToOrder,
  updateOrderItemQuantity,
  cancelOrderItem,
  updateOrderStatus,
  splitOrder,
  cancelOrder,
  listOrders,
  getOrderById,
  getActiveOrders,
};
