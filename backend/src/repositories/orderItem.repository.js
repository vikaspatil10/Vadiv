'use strict';
const OrderItem = require('../models/OrderItem');

const findById = (id) => OrderItem.findById(id);

const findByOrderId = (orderId) => OrderItem.find({ orderId });

const create = (data) => OrderItem.create(data);

const createMany = (items) => OrderItem.insertMany(items);

const updateById = (id, update) =>
  OrderItem.findByIdAndUpdate(id, update, { new: true, runValidators: true });

const deleteById = (id) => OrderItem.findByIdAndDelete(id);

module.exports = { findById, findByOrderId, create, createMany, updateById, deleteById };
