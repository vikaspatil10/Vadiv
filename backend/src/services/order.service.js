'use strict';
const orderRepo = require('../repositories/order.repository');
const orderItemRepo = require('../repositories/orderItem.repository');
const menuItemRepo = require('../repositories/menuItem.repository');
const tableRepo = require('../repositories/table.repository');
const { generateOrderNumber } = require('../utils/orderNumber');
const { getIO } = require('../sockets/io');
const { VALID_TRANSITIONS } = require('../config/constants');
const { NotFoundError, ConflictError, ValidationError } = require('../utils/errors');
const { parsePagination } = require('../utils/pagination');

// ─── Helpers ──────────────────────────────────────────────────────────────────

const emitEvent = (event, payload) => {
  const io = getIO();
  if (io) io.emit(event, payload);
};

const getTableId = (table) => (table?._id || table).toString();

const populateAndReturn = (id) => orderRepo.findById(id);

// ─── Create Order ─────────────────────────────────────────────────────────────

/**
 * Create a new order. Requirements: 7.1–7.6, 23.4
 */
const createOrder = async ({ tableId, items, idempotencyKey }, waiterId) => {
  // Idempotency check (Req 23.4)
  if (idempotencyKey) {
    const existing = await orderRepo.findByIdempotencyKey(idempotencyKey);
    if (existing) return populateAndReturn(existing._id);
  }

  // Validate table status (Req 4.9)
  const table = await tableRepo.findById(tableId);
  if (!table) throw new NotFoundError('Table');
  // Check for existing active order for this table
const activeOrders = await orderRepo.findActiveByTableId(tableId);
const activeOrder = Array.isArray(activeOrders) ? activeOrders[0] : activeOrders;
if (activeOrder) {
  // Add items to the existing active order
  return addItemsToOrder(activeOrder._id, { items }, waiterId);
}

  // Validate all menu items are available (Req 7.4)
  const menuItems = await Promise.all(items.map((i) => menuItemRepo.findById(i.menuItemId)));
  const invalid = items.filter((_, idx) => !menuItems[idx] || !menuItems[idx].available || menuItems[idx].isDeleted);
  if (invalid.length > 0) {
    throw new ValidationError('Some menu items are unavailable or do not exist', [
      { field: 'items', message: 'One or more items are unavailable', code: 'ITEM_UNAVAILABLE' },
    ]);
  }

  // Generate order number (Req 7.5)
  const orderNumber = await generateOrderNumber();

  // Create order
  const order = await orderRepo.create({
    orderNumber,
    tableId,
    waiterId,
    status: 'pending',
    idempotencyKey: idempotencyKey || undefined,
    createdBy: waiterId,
  });

  // Create order items with snapshots
  const orderItems = await orderItemRepo.createMany(
    items.map((item, idx) => ({
      orderId: order._id,
      menuItemId: item.menuItemId,
      menuItemSnapshot: {
        name: menuItems[idx].name,
        price: menuItems[idx].price,
        gstRate: menuItems[idx].gstRate,
        foodType: menuItems[idx].foodType,
      },
      quantity: item.quantity,
      specialInstructions: item.specialInstructions || undefined,
    }))
  );

  // Link items to order
  await orderRepo.updateById(order._id, { $set: { items: orderItems.map((i) => i._id) } });

  // Update table to occupied (Req 4.2)
  await tableRepo.updateStatus(tableId, 'occupied');
  emitEvent('table:status_changed', { tableId, status: 'occupied' });

  const populated = await populateAndReturn(order._id);

  // Emit order:new to kitchen/waiter/admin (Req 7.2)
  emitEvent('order:new', { order: populated });

  return populated;
};

// ─── Add Items ────────────────────────────────────────────────────────────────

const addItemsToOrder = async (orderId, { items }, userId) => {
  const order = await orderRepo.findById(orderId);
  if (!order) throw new NotFoundError('Order');

  const allowedStatuses = ['pending', 'accepted', 'preparing', 'ready', 'served'];
  if (!allowedStatuses.includes(order.status)) {
    throw new ConflictError(`Cannot add items to an order with status '${order.status}'`);
  }

  const menuItems = await Promise.all(items.map((i) => menuItemRepo.findById(i.menuItemId)));
  const invalid = items.filter((_, idx) => !menuItems[idx] || !menuItems[idx].available);
  if (invalid.length > 0) {
    throw new ValidationError('Some menu items are unavailable', [
      { field: 'items', message: 'One or more items are unavailable', code: 'ITEM_UNAVAILABLE' },
    ]);
  }

  const newItems = await orderItemRepo.createMany(
    items.map((item, idx) => ({
      orderId: order._id,
      menuItemId: item.menuItemId,
      menuItemSnapshot: {
        name: menuItems[idx].name,
        price: menuItems[idx].price,
        gstRate: menuItems[idx].gstRate,
        foodType: menuItems[idx].foodType,
      },
      quantity: item.quantity,
      specialInstructions: item.specialInstructions || undefined,
    }))
  );

  const runningStatus = order.status === 'served' ? 'pending' : order.status;
  await orderRepo.updateById(orderId, {
    $push: { items: { $each: newItems.map((i) => i._id) } },
    $set: { status: runningStatus, updatedBy: userId },
  });

  if (order.status === 'served') {
    const tableId = order.tableId?._id?.toString?.() || order.tableId?.toString?.() || order.tableId;
    await tableRepo.updateStatus(tableId, 'occupied');
    emitEvent('table:status_changed', { tableId, status: 'occupied' });
  }

  const populated = await populateAndReturn(orderId);
  emitEvent('order:updated', { orderId, changes: populated });
  return populated;
};

// ─── Update Item Quantity ─────────────────────────────────────────────────────

const updateOrderItemQuantity = async (orderId, itemId, { quantity }, userId) => {
  const order = await orderRepo.findById(orderId);
  if (!order) throw new NotFoundError('Order');

  const item = await orderItemRepo.findById(itemId);
  if (!item) throw new NotFoundError('Order item');

  if (item.status !== 'pending') {
    throw new ConflictError('Cannot update quantity of an item that has already been accepted');
  }

  await orderItemRepo.updateById(itemId, { $set: { quantity } });
  await orderRepo.updateById(orderId, { $set: { updatedBy: userId } });

  return populateAndReturn(orderId);
};

// ─── Cancel Order Item ────────────────────────────────────────────────────────

const cancelOrderItem = async (orderId, itemId, userId) => {
  const order = await orderRepo.findById(orderId);
  if (!order) throw new NotFoundError('Order');

  const item = await orderItemRepo.findById(itemId);
  if (!item) throw new NotFoundError('Order item');

  if (item.status !== 'pending') {
    throw new ConflictError('Can only cancel items with status pending');
  }

  await orderItemRepo.updateById(itemId, { $set: { status: 'cancelled' } });
  await orderRepo.updateById(orderId, { $set: { updatedBy: userId } });

  emitEvent('order:item_cancelled', { orderId, itemId, status: 'cancelled' });

  return populateAndReturn(orderId);
};

// ─── Update Order Status ──────────────────────────────────────────────────────

const updateOrderStatus = async (orderId, { status: newStatus, reason }, userId) => {
  const order = await orderRepo.findById(orderId);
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

  await orderRepo.updateById(orderId, { $set: updateFields });

  // Side effects
  if (newStatus === 'cancelled') {
    const tableId = getTableId(order.tableId);
    const activeOrders = await orderRepo.findActiveByTableId(tableId);
    if (activeOrders.length === 0) {
      await tableRepo.updateStatus(tableId, 'available');
      emitEvent('table:status_changed', { tableId, status: 'available' });
    }
  }

  const populated = await populateAndReturn(orderId);
  emitEvent('order:status_changed', { orderId, status: newStatus, updatedAt: new Date() });
  return populated;
};

// ─── Split Order ──────────────────────────────────────────────────────────────

const splitOrder = async (orderId, { itemIds }, userId) => {
  const order = await orderRepo.findById(orderId);
  if (!order) throw new NotFoundError('Order');

  if (!['pending', 'accepted'].includes(order.status)) {
    throw new ConflictError(`Cannot split an order with status '${order.status}'`);
  }

  // Validate item IDs belong to this order
  const orderItemIds = order.items.map((i) => i._id.toString());
  const invalid = itemIds.filter((id) => !orderItemIds.includes(id));
  if (invalid.length > 0) {
    throw new ValidationError('Some item IDs do not belong to this order', [
      { field: 'itemIds', message: 'Invalid item IDs', code: 'INVALID_ITEMS' },
    ]);
  }

  // Create new child order
  const newOrderNumber = await generateOrderNumber();
  const newOrder = await orderRepo.create({
    orderNumber: newOrderNumber,
    tableId: order.tableId,
    waiterId: order.waiterId,
    status: 'pending',
    parentOrderId: order._id,
    createdBy: userId,
  });

  // Move items to new order
  await orderItemRepo.findByOrderId(orderId); // ensure loaded
  await Promise.all(
    itemIds.map((itemId) =>
      orderItemRepo.updateById(itemId, { $set: { orderId: newOrder._id } })
    )
  );

  // Update parent order items list
  const remainingItemIds = orderItemIds.filter((id) => !itemIds.includes(id));
  await orderRepo.updateById(orderId, {
    $set: { items: remainingItemIds, updatedBy: userId },
  });

  // Set new order items
  await orderRepo.updateById(newOrder._id, { $set: { items: itemIds } });

  const [updatedParent, updatedChild] = await Promise.all([
    populateAndReturn(orderId),
    populateAndReturn(newOrder._id),
  ]);

  emitEvent('order:new', { order: updatedChild });
  emitEvent('order:updated', { orderId, changes: updatedParent });
  emitEvent('order:split', { originalOrderId: orderId, newOrderId: newOrder._id.toString() });

  return { originalOrder: updatedParent, newOrder: updatedChild };
};

// ─── Cancel Order ─────────────────────────────────────────────────────────────

const cancelOrder = async (orderId, { reason }, userId, userRole) => {
  const order = await orderRepo.findById(orderId);
  if (!order) throw new NotFoundError('Order');

  const cancellableByWaiter = ['pending', 'accepted'];
  const cancellableByAdmin = ['pending', 'accepted', 'preparing', 'ready', 'served'];

  if (userRole === 'admin') {
    if (!cancellableByAdmin.includes(order.status)) {
      throw new ConflictError(`Cannot cancel an order with status '${order.status}'`);
    }
  } else {
    if (!cancellableByWaiter.includes(order.status)) {
      throw new ConflictError(`Cannot cancel an order with status '${order.status}'`);
    }
  }

  await orderRepo.updateById(orderId, {
    $set: {
      status: 'cancelled',
      cancelledAt: new Date(),
      cancelledBy: userId,
      cancellationReason: reason,
      updatedBy: userId,
    },
  });

  // Free table if no other active orders (Req 10.5)
  const tableId = getTableId(order.tableId);
  const activeOrders = await orderRepo.findActiveByTableId(tableId);
  if (activeOrders.length === 0) {
    await tableRepo.updateStatus(tableId, 'available');
    emitEvent('table:status_changed', { tableId, status: 'available' });
  }

  const populated = await populateAndReturn(orderId);
  emitEvent('order:cancelled', { orderId, tableId, reason });
  return populated;
};

// ─── List / Get ───────────────────────────────────────────────────────────────

const listOrders = async (query) => {
  const { page, pageSize, skip } = parsePagination(query);
  const { tableId, status, waiterId, from, to } = query;
  const { orders, total } = await orderRepo.findAll({ tableId, status, waiterId, from, to, skip, pageSize });
  return { orders, page, pageSize, total };
};

const getOrderById = async (id) => {
  const order = await orderRepo.findById(id);
  if (!order) throw new NotFoundError('Order');
  return order;
};

const getActiveOrders = () => orderRepo.findActiveOrders();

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
