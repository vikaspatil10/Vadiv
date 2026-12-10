'use strict';
const Order = require('../models/Order');

const populateOrder = (query) =>
  query
    .populate('tableId', 'tableNumber section capacity status')
    .populate('waiterId', 'name email')
    .populate('items')
    .populate('cancelledBy', 'name email');

const findById = (id) => populateOrder(Order.findById(id));

const findByIdempotencyKey = (key) => Order.findOne({ idempotencyKey: key });

const create = (data) => Order.create(data);

const updateById = (id, update) =>
  Order.findByIdAndUpdate(id, update, { new: true, runValidators: true });

const findAll = async ({ tableId, status, waiterId, from, to, skip, pageSize }) => {
  const filter = {};
  if (tableId) filter.tableId = tableId;
  if (status) filter.status = status;
  if (waiterId) filter.waiterId = waiterId;
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = new Date(from);
    if (to) filter.createdAt.$lte = new Date(to);
  }

  const [orders, total] = await Promise.all([
    populateOrder(Order.find(filter).skip(skip).limit(pageSize).sort({ createdAt: -1 })),
    Order.countDocuments(filter),
  ]);

  return { orders, total };
};

const findActiveByTableId = (tableId) =>
  Order.find({
    tableId,
    status: { $in: ['pending', 'accepted', 'preparing', 'ready', 'served'] },
  });

const findActiveOrders = () =>
  populateOrder(
    Order.find({ status: { $in: ['pending', 'accepted', 'preparing'] } }).sort({ createdAt: 1 })
  );

module.exports = {
  findById,
  findByIdempotencyKey,
  create,
  updateById,
  findAll,
  findActiveByTableId,
  findActiveOrders,
};
