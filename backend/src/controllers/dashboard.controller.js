'use strict';
const dashboardService = require('../services/dashboard.service');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse } = require('../utils/response');
const { AuthorizationError } = require('../utils/errors');

const getSummaryHandler = asyncHandler(async (req, res) => {
  const data = await dashboardService.getSummary(req.branchId);
  if (req.user.role === 'counter_staff') {
    return successResponse(
      res,
      {
        totalSales: data.totalSales,
        totalOrders: data.totalOrders,
        pendingCount: data.pendingCount,
      },
      "Today's sales retrieved"
    );
  }
  return successResponse(res, data, 'Dashboard summary retrieved');
});

const getRevenueTrendHandler = asyncHandler(async (req, res) => {
  if (req.user.role === 'counter_staff') {
    throw new AuthorizationError('Counter staff can only view today\'s sales');
  }
  const data = await dashboardService.getRevenueTrend(req.branchId, req.query.from, req.query.to);
  return successResponse(res, data, 'Revenue trend retrieved');
});

const getWaiterPerformanceHandler = asyncHandler(async (req, res) => {
  if (req.user.role === 'counter_staff') {
    throw new AuthorizationError('Counter staff can only view today\'s sales');
  }
  const data = await dashboardService.getWaiterPerformance(req.branchId, req.query.from, req.query.to);
  return successResponse(res, data, 'Waiter performance retrieved');
});

const getKitchenEfficiencyHandler = asyncHandler(async (req, res) => {
  if (req.user.role === 'counter_staff') {
    throw new AuthorizationError('Counter staff can only view today\'s sales');
  }
  const data = await dashboardService.getKitchenEfficiency(req.branchId);
  return successResponse(res, data, 'Kitchen efficiency retrieved');
});

module.exports = {
  getSummaryHandler,
  getRevenueTrendHandler,
  getWaiterPerformanceHandler,
  getKitchenEfficiencyHandler,
};
