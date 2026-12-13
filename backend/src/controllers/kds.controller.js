'use strict';
const orderService = require('../services/order.service');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse } = require('../utils/response');

const getActiveOrdersHandler = asyncHandler(async (req, res) => {
  const orders = await orderService.getActiveOrders(req.branchId);
  return successResponse(res, orders, 'Active orders retrieved successfully');
});

module.exports = { getActiveOrdersHandler };
