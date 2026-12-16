'use strict';
const mongoose = require('mongoose');
const orderRepo = require('../repositories/order.repository');
const orderItemRepo = require('../repositories/orderItem.repository');
const menuItemRepo = require('../repositories/menuItem.repository');
const tableRepo = require('../repositories/table.repository');
const { generateOrderNumber } = require('../utils/orderNumber');
const { emitToBranch } = require('../sockets/io');
const { invalidateSummaryCache } = require('./dashboard.service');
const { VALID_TRANSITIONS } = require('../config/constants');
const { NotFoundError, ConflictError, ValidationError } = require('../utils/errors');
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

const buildOrderItemsDocs = (items, menuMap, branchId, orderId) =>
  items.map((item) => {
    const menuItem = menuMap.get(String(item.menuItemId));
    return {
      _id: new mongoose.Types.ObjectId(),
      branchId,
      orderId,
      menuItemId: item.menuItemId,
      menuItemSnapshot: {
        name: menuItem.name,
        price: menuItem.price,
        gstRate: menuItem.gstRate,
        foodType: menuItem.foodType,
      },
      quantity: item.quantity,
      specialInstructions: item.specialInstructions || undefined,
    };
  });

const createOrder = async ({ orderType = 'dine_in', tableId, items, idempotencyKey }, waiterId, branchId, branchCode = '') => {
  if (idempotencyKey) {
    const existing = await orderRepo.findByIdempotencyKey(idempotencyKey, branchId);
    if (existing) return populateAndReturn(existing._id, branchId);
  }

  let resolvedTableId = null;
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

    const activeOrder = Array.isArray(activeOrders) ? activeOrders[0] : activeOrders;
    if (activeOrder) {
      return addItemsToOrder(activeOrder._id, { items }, waiterId, branchId);
    }
  }

  const [menuMap, orderNumber] = await Promise.all([
    resolveMenuItemsMap(items, branchId),
    generateOrderNumber(branchId, branchCode),
  ]);

  const orderId = new mongoose.Types.ObjectId();
  const orderItemDocs = buildOrderItemsDocs(items, menuMap, branchId, orderId);

  const tasks = [
    orderRepo.create({
      _id: orderId,
      branchId,
      orderNumber,
      orderType,
      tableId: resolvedTableId,
      waiterId,
      status: 'pending',
      items: orderItemDocs.map((d) => d._id),
      idempotencyKey: idempotencyKey || undefined,
      createdBy: waiterId,
    }),
    orderItemRepo.createMany(orderItemDocs),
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

const addItemsToOrder = async (orderId, { items }, userId, branchId) => {
  const order = await orderRepo.findById(orderId, branchId);
  if (!order) throw new NotFoundError('Order');

  const allowedStatuses = ['pending', 'accepted', 'preparing', 'ready', 'served'];
  if (!allowedStatuses.includes(order.status)) {
    throw new ConflictError(`Cannot add items to an order with status '${order.status}'`);
  }

  const menuMap = await resolveMenuItemsMap(items, branchId);
  const orderItemDocs = buildOrderItemsDocs(items, menuMap, branchId, order._id);
  const newItems = await orderItemRepo.createMany(orderItemDocs);

  const runningStatus = order.status === 'served' ? 'pending' : order.status;
  await orderRepo.updateById(
    orderId,
    {
      $push: { items: { $each: newItems.map((i) => i._id) } },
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
  invalidateSummaryCache(branchId);
  emitToBranch(branchId, 'order:updated', { orderId, changes: populated });
  return populated;
};

const updateOrderItemQuantity = async (orderId, itemId, { quantity }, userId, branchId) => {
  const order = await orderRepo.findById(orderId, branchId);
  if (!order) throw new NotFoundError('Order');

  const item = await orderItemRepo.findById(itemId);
  if (!item || item.orderId.toString() !== order._id.toString()) throw new NotFoundError('Order item');

  if (item.status !== 'pending') {
    throw new ConflictError('Cannot update quantity of an item that has already been accepted');
  }

  await orderItemRepo.updateById(itemId, { $set: { quantity } });
  await orderRepo.updateById(orderId, { $set: { updatedBy: userId } }, branchId);

  const populated = await populateAndReturn(orderId, branchId);
  emitToBranch(branchId, 'order:updated', { orderId, changes: populated });
  return populated;
};

const cancelOrderItem = async (orderId, itemId, userId, branchId) => {
  const order = await orderRepo.findById(orderId, branchId);
  if (!order) throw new NotFoundError('Order');

  const item = await orderItemRepo.findById(itemId);
  if (!item || item.orderId.toString() !== order._id.toString()) throw new NotFoundError('Order item');

  if (item.status !== 'pending') {
    throw new ConflictError('Can only cancel items with status pending');
  }

  await orderItemRepo.updateById(itemId, { $set: { status: 'cancelled' } });
  await orderRepo.updateById(orderId, { $set: { updatedBy: userId } }, branchId);

  const populated = await populateAndReturn(orderId, branchId);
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
  if (newStatus === 'served') updateFields.servedAt = new Date();
  if (newStatus === 'completed') updateFields.completedAt = new Date();
  if (newStatus === 'cancelled') {
    updateFields.cancelledAt = new Date();
    updateFields.cancelledBy = userId;
    if (reason) updateFields.cancellationReason = reason;
  }

  await orderRepo.updateById(orderId, { $set: updateFields }, branchId);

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

  const orderItemIds = order.items.map((i) => i._id.toString());
  const invalid = itemIds.filter((id) => !orderItemIds.includes(id));
  if (invalid.length > 0) {
    throw new ValidationError('Some item IDs do not belong to this order', [
      { field: 'itemIds', message: 'Invalid item IDs', code: 'INVALID_ITEMS' },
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
    parentOrderId: order._id,
    createdBy: userId,
  });

  await orderItemRepo.findByOrderId(orderId);
  await Promise.all(
    itemIds.map((itemId) =>
      orderItemRepo.updateById(itemId, { $set: { orderId: newOrder._id } })
    )
  );

  const remainingItemIds = orderItemIds.filter((id) => !itemIds.includes(id));
  await orderRepo.updateById(orderId, { $set: { items: remainingItemIds, updatedBy: userId } }, branchId);
  await orderRepo.updateById(newOrder._id, { $set: { items: itemIds } }, branchId);

  const [updatedParent, updatedChild] = await Promise.all([
    populateAndReturn(orderId, branchId),
    populateAndReturn(newOrder._id, branchId),
  ]);

  emitToBranch(branchId, 'order:new', { order: updatedChild });
  emitToBranch(branchId, 'order:updated', { orderId, changes: updatedParent });
  emitToBranch(branchId, 'order:split', { originalOrderId: orderId, newOrderId: newOrder._id.toString() });

  return { originalOrder: updatedParent, newOrder: updatedChild };
};

const cancelOrder = async (orderId, { reason }, userId, userRole, branchId) => {
  const order = await orderRepo.findById(orderId, branchId);
  if (!order) throw new NotFoundError('Order');

  const cancellableStatuses = ['pending', 'accepted', 'preparing', 'ready', 'served'];
  if (!cancellableStatuses.includes(order.status)) {
    throw new ConflictError(`Cannot cancel an order with status '${order.status}'`);
  }

  await orderRepo.updateById(
    orderId,
    {
      $set: {
        status: 'cancelled',
        cancelledAt: new Date(),
        cancelledBy: userId,
        cancellationReason: reason,
        updatedBy: userId,
      },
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
