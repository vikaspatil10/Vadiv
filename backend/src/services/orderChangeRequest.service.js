'use strict';
const OrderChangeRequest = require('../models/OrderChangeRequest');
const User = require('../models/User');
const orderRepo = require('../repositories/order.repository');
const orderService = require('./order.service');
const auditLog = require('./auditLog.service');
const { emitToBranch } = require('../sockets/io');
const { NotFoundError, ConflictError, ValidationError, AuthorizationError } = require('../utils/errors');

const isAdminRole = (role) => ['admin', 'super_admin'].includes(String(role || '').toLowerCase());

const listRequests = async ({ status = 'pending', orderId } = {}, branchId) => {
  const filter = { branchId };
  if (status && status !== 'all') filter.status = status;
  if (orderId) filter.orderId = orderId;
  return OrderChangeRequest.find(filter).sort({ createdAt: -1 }).limit(100).lean();
};

const createRequest = async (orderId, payload, actor, branchId) => {
  const order = await orderRepo.findById(orderId, branchId);
  if (!order) throw new NotFoundError('Order');

  if (['cancelled', 'completed'].includes(order.status)) {
    throw new ConflictError(`Cannot request changes for a '${order.status}' order`);
  }

  const { requestType, itemId, requestedQuantity, reason } = payload;
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    throw new ValidationError('A short reason is required', [
      { field: 'reason', message: 'Reason is required', code: 'REASON_REQUIRED' },
    ]);
  }

  let itemName = '';
  let currentQuantity = null;
  let finalRequestedQty = null;

  if (requestType === 'update_quantity' || requestType === 'remove_item') {
    const item = (order.items || []).find(
      (i) => i?._id?.toString() === String(itemId) && i.status !== 'cancelled'
    );
    if (!item) throw new NotFoundError('Order item');

    itemName = item.menuItemSnapshot?.name || 'Item';
    currentQuantity = Number(item.quantity) || 1;

    const existing = await OrderChangeRequest.findOne({
      branchId,
      orderId,
      itemId,
      status: 'pending',
    });

    if (requestType === 'update_quantity') {
      finalRequestedQty = Number(requestedQuantity);
      if (!Number.isInteger(finalRequestedQty) || finalRequestedQty < 1) {
        throw new ValidationError('Requested quantity must be at least 1');
      }
      if (finalRequestedQty === currentQuantity) {
        if (existing) {
          const reverted = existing.toObject();
          reverted.orderId = existing.orderId.toString();
          reverted.itemId = existing.itemId ? existing.itemId.toString() : null;
          await OrderChangeRequest.deleteOne({ _id: existing._id });
          emitToBranch(branchId, 'order:change_resolved', { request: { ...reverted, status: 'rejected' } });
          return { ...reverted, reverted: true };
        }
        throw new ValidationError('Requested quantity must be different from current quantity');
      }
    }

    if (existing) {
      existing.requestType = requestType;
      existing.itemName = itemName;
      existing.currentQuantity = currentQuantity;
      existing.requestedQuantity = finalRequestedQty;
      existing.reason = cleanReason;
      await existing.save();
      const updated = existing.toObject();
      emitToBranch(branchId, 'order:change_requested', { request: updated });
      return updated;
    }
  } else {
    const dup = await OrderChangeRequest.findOne({
      branchId,
      orderId,
      requestType: 'cancel_order',
      status: 'pending',
    }).lean();
    if (dup) {
      throw new ConflictError('A cancel request for this order is already pending Admin approval');
    }
  }

  const requesterDoc = await User.findById(actor.id).select('name').lean();
  const requestedByName = requesterDoc?.name || 'Staff';

  const doc = await OrderChangeRequest.create({
    branchId,
    orderId: order._id,
    orderNumber: order.orderNumber,
    orderType: order.orderType || 'dine_in',
    tableNumber: order.tableId?.tableNumber || '',
    requestType,
    itemId: itemId || null,
    itemName,
    currentQuantity,
    requestedQuantity: finalRequestedQty,
    reason: cleanReason,
    requestedBy: actor.id,
    requestedByName,
    status: 'pending',
  });

  const saved = doc.toObject();
  emitToBranch(branchId, 'order:change_requested', { request: saved });
  return saved;
};

const approveRequest = async (requestId, reviewNote, actor, branchId) => {
  if (!isAdminRole(actor.role)) {
    throw new AuthorizationError('Only Admin can approve order change requests');
  }

  const reqDoc = await OrderChangeRequest.findOne({ _id: requestId, branchId });
  if (!reqDoc) throw new NotFoundError('Change request');
  if (reqDoc.status !== 'pending') {
    throw new ConflictError(`Request has already been ${reqDoc.status}`);
  }

  const orderIdStr = reqDoc.orderId.toString();
  let updatedOrder = null;
  if (reqDoc.requestType === 'update_quantity') {
    updatedOrder = await orderService.updateOrderItemQuantity(
      orderIdStr,
      reqDoc.itemId.toString(),
      { quantity: reqDoc.requestedQuantity },
      actor.id,
      branchId,
      actor.role
    );
  } else if (reqDoc.requestType === 'remove_item') {
    updatedOrder = await orderService.cancelOrderItem(
      orderIdStr,
      reqDoc.itemId.toString(),
      actor.id,
      branchId,
      actor.role
    );
  } else if (reqDoc.requestType === 'cancel_order') {
    updatedOrder = await orderService.cancelOrder(
      orderIdStr,
      { reason: reqDoc.reason },
      actor.id,
      actor.role,
      branchId
    );
  }

  reqDoc.status = 'approved';
  reqDoc.reviewedBy = actor.id;
  reqDoc.reviewedAt = new Date();
  reqDoc.reviewNote = String(reviewNote || '').trim();
  await reqDoc.save();

  auditLog.log({
    branchId,
    actorId: actor.id,
    actorRole: actor.role,
    actionType: 'ORDER_CHANGE_APPROVED',
    resourceType: 'order',
    resourceId: reqDoc.orderId,
    afterState: {
      requestType: reqDoc.requestType,
      itemName: reqDoc.itemName,
      fromQty: reqDoc.currentQuantity,
      toQty: reqDoc.requestedQuantity,
      reason: reqDoc.reason,
      requestedBy: reqDoc.requestedByName,
    },
  });

  const resolved = reqDoc.toObject();
  resolved.orderId = reqDoc.orderId.toString();
  resolved.itemId = reqDoc.itemId ? reqDoc.itemId.toString() : null;
  emitToBranch(branchId, 'order:change_resolved', { request: resolved, order: updatedOrder });
  return { request: resolved, order: updatedOrder };
};

const rejectRequest = async (requestId, reviewNote, actor, branchId) => {
  if (!isAdminRole(actor.role)) {
    throw new AuthorizationError('Only Admin can reject order change requests');
  }

  const reqDoc = await OrderChangeRequest.findOne({ _id: requestId, branchId });
  if (!reqDoc) throw new NotFoundError('Change request');
  if (reqDoc.status !== 'pending') {
    throw new ConflictError(`Request has already been ${reqDoc.status}`);
  }

  reqDoc.status = 'rejected';
  reqDoc.reviewedBy = actor.id;
  reqDoc.reviewedAt = new Date();
  reqDoc.reviewNote = String(reviewNote || '').trim();
  await reqDoc.save();

  const resolved = reqDoc.toObject();
  resolved.orderId = reqDoc.orderId.toString();
  resolved.itemId = reqDoc.itemId ? reqDoc.itemId.toString() : null;
  emitToBranch(branchId, 'order:change_resolved', { request: resolved });
  return { request: resolved };
};

module.exports = {
  listRequests,
  createRequest,
  approveRequest,
  rejectRequest,
};
