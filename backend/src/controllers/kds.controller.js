'use strict';
const orderService = require('../services/order.service');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse } = require('../utils/response');

/**
 * GET /api/v1/kds/orders
 * Returns all active orders (pending, accepted, preparing) for the KDS screen.
 * Requirements: 11.1, 11.3, 11.10
 */
const getActiveOrdersHandler = asyncHandler(async (req, res) => {
  const orders = await orderService.getActiveOrders();
  return successResponse(res, orders, 'Active orders retrieved successfully');
});

module.exports = { getActiveOrdersHandler };
