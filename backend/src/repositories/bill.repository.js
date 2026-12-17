'use strict';
const Bill = require('../models/Bill');

const populateBill = (query) =>
  query
    .populate('branchId', 'name code address phone gstNumber')
    .populate('orderId', 'orderNumber status tableId waiterId')
    .populate('tableId', 'tableNumber section')
    .populate('transactions')
    .populate('createdBy', 'name email')
    .populate('refundedBy', 'name email');

const findById = (id, branchId) => {
  const filter = branchId ? { _id: id, branchId } : { _id: id };
  return populateBill(Bill.findOne(filter));
};

const findByOrderId = (orderId, branchId) => {
  const filter = branchId ? { orderId, branchId } : { orderId };
  return populateBill(Bill.findOne(filter));
};

const create = (data) => Bill.create(data);

const updateById = (id, update, branchId) => {
  const filter = branchId ? { _id: id, branchId } : { _id: id };
  return Bill.findOneAndUpdate(filter, update, { new: true, runValidators: true });
};

module.exports = { findById, findByOrderId, create, updateById };
