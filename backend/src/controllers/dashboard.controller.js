'use strict';
const dashboardService = require('../services/dashboard.service');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse } = require('../utils/response');

const getSummaryHandler = asyncHandler(async (req, res) => {
  const data = await dashboardService.getSummary();
  return successResponse(res, data, 'Dashboard summary retrieved');
});

const getRevenueTrendHandler = asyncHandler(async (req, res) => {
  const data = await dashboardService.getRevenueTrend();
  return successResponse(res, data, 'Revenue trend retrieved');
});

const getWaiterPerformanceHandler = asyncHandler(async (req, res) => {
  const data = await dashboardService.getWaiterPerformance();
  return successResponse(res, data, 'Waiter performance retrieved');
});

const getKitchenEfficiencyHandler = asyncHandler(async (req, res) => {
  const data = await dashboardService.getKitchenEfficiency();
  return successResponse(res, data, 'Kitchen efficiency retrieved');
});

module.exports = {
  getSummaryHandler,
  getRevenueTrendHandler,
  getWaiterPerformanceHandler,
  getKitchenEfficiencyHandler,
};
