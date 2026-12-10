'use strict';
const Bill = require('../models/Bill');

const populateBill = (query) =>
  query
    .populate('orderId', 'orderNumber status tableId waiterId')
    .populate('tableId', 'tableNumber section')
    .populate('transactions')
    .populate('createdBy', 'name email')
    .populate('refundedBy', 'name email');

const findById = (id) => populateBill(Bill.findById(id));

const findByOrderId = (orderId) => populateBill(Bill.findOne({ orderId }));

const create = (data) => Bill.create(data);

const updateById = (id, update) =>
  Bill.findByIdAndUpdate(id, update, { new: true, runValidators: true });

module.exports = { findById, findByOrderId, create, updateById };
