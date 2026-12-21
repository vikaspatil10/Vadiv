'use strict';
const orderService = require('../services/order.service');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse, paginatedResponse } = require('../utils/response');

const listOrdersHandler = asyncHandler(async (req, res) => {
  const { orders, page, pageSize, total } = await orderService.listOrders(req.query, req.branchId);
  return paginatedResponse(res, orders, 'Orders retrieved successfully', page, pageSize, total);
});

const createOrderHandler = asyncHandler(async (req, res) => {
  const order = await orderService.createOrder(req.body, req.user.id, req.branchId, req.branchCode);
  return successResponse(res, order, 'Order created successfully', null, 201);
});

const getOrderHandler = asyncHandler(async (req, res) => {
  const order = await orderService.getOrderById(req.params.id, req.branchId);
  return successResponse(res, order, 'Order retrieved successfully');
});

const updateOrderStatusHandler = asyncHandler(async (req, res) => {
  const order = await orderService.updateOrderStatus(req.params.id, req.body, req.user.id, req.branchId);
  return successResponse(res, order, 'Order status updated');
});

const addItemsHandler = asyncHandler(async (req, res) => {
  const order = await orderService.addItemsToOrder(req.params.id, req.body, req.user.id, req.branchId, req.user.role);
  return successResponse(res, order, 'Items added to order');
});

const updateItemHandler = asyncHandler(async (req, res) => {
  const order = await orderService.updateOrderItemQuantity(req.params.id, req.params.itemId, req.body, req.user.id, req.branchId, req.user.role);
  return successResponse(res, order, 'Order item updated');
});

const cancelItemHandler = asyncHandler(async (req, res) => {
  const order = await orderService.cancelOrderItem(req.params.id, req.params.itemId, req.user.id, req.branchId, req.user.role);
  return successResponse(res, order, 'Order item cancelled');
});

const splitOrderHandler = asyncHandler(async (req, res) => {
  const result = await orderService.splitOrder(req.params.id, req.body, req.user.id, req.branchId, req.branchCode);
  return successResponse(res, result, 'Order split successfully', null, 201);
});

const cancelOrderHandler = asyncHandler(async (req, res) => {
  const order = await orderService.cancelOrder(req.params.id, req.body, req.user.id, req.user.role, req.branchId);
  return successResponse(res, order, 'Order cancelled');
});

module.exports = {
  listOrdersHandler,
  createOrderHandler,
  getOrderHandler,
  updateOrderStatusHandler,
  addItemsHandler,
  updateItemHandler,
  cancelItemHandler,
  splitOrderHandler,
  cancelOrderHandler,
};
