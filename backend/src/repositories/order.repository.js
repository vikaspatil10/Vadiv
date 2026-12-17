'use strict';
const Order = require('../models/Order');

const populateOrder = (query) =>
  query
    .populate('tableId', 'tableNumber section capacity status')
    .populate('waiterId', 'name email');

const findById = (id, branchId) => {
  const filter = branchId ? { _id: id, branchId } : { _id: id };
  return populateOrder(Order.findOne(filter)).lean();
};

const findByIdempotencyKey = (key, branchId) =>
  Order.findOne(branchId ? { branchId, idempotencyKey: key } : { idempotencyKey: key }).lean();

const create = (data) => Order.create(data);

const updateById = (id, update, branchId) => {
  const filter = branchId ? { _id: id, branchId } : { _id: id };
  return Order.findOneAndUpdate(filter, update, { new: true, runValidators: true });
};

const updateEmbeddedItem = (orderId, itemId, setFields, branchId) => {
  const filter = branchId
    ? { _id: orderId, branchId, 'items._id': itemId }
    : { _id: orderId, 'items._id': itemId };
  return Order.findOneAndUpdate(filter, { $set: setFields }, { new: true, runValidators: true });
};

const findAll = async ({ branchId, orderType, tableId, status, waiterId, from, to, skip, pageSize }) => {
  const filter = { branchId };
  if (orderType) filter.orderType = orderType;
  if (tableId) filter.tableId = tableId;
  if (status) {
    const statuses = String(status).split(',').map((s) => s.trim()).filter(Boolean);
    filter.status = statuses.length > 1 ? { $in: statuses } : statuses[0];
  }
  if (waiterId) filter.waiterId = waiterId;
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = new Date(from);
    if (to) filter.createdAt.$lte = new Date(to);
  }

  const [orders, total] = await Promise.all([
    populateOrder(Order.find(filter).skip(skip).limit(pageSize).sort({ createdAt: -1 })).lean(),
    Order.countDocuments(filter),
  ]);

  return { orders, total };
};

const findActiveByTableId = (tableId, branchId) => {
  const filter = {
    tableId,
    status: { $in: ['pending', 'accepted', 'preparing', 'ready', 'served'] },
  };
  if (branchId) filter.branchId = branchId;
  return Order.find(filter).lean();
};

const findActiveOrders = (branchId) =>
  populateOrder(
    Order.find({ branchId, status: { $in: ['pending', 'accepted', 'preparing', 'ready', 'served'] } }).sort({ createdAt: 1 })
  ).lean();

module.exports = {
  findById,
  findByIdempotencyKey,
  create,
  updateById,
  updateEmbeddedItem,
  findAll,
  findActiveByTableId,
  findActiveOrders,
};
