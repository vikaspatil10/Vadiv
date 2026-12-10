'use strict';
const express = require('express');
const {
  getSummaryHandler, getRevenueTrendHandler,
  getWaiterPerformanceHandler, getKitchenEfficiencyHandler,
} = require('../controllers/dashboard.controller');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');

const router = express.Router();

router.get('/summary', authenticate, authorize('dashboard:read'), getSummaryHandler);
router.get('/revenue-trend', authenticate, authorize('dashboard:read'), getRevenueTrendHandler);
router.get('/waiter-performance', authenticate, authorize('dashboard:read'), getWaiterPerformanceHandler);
router.get('/kitchen-efficiency', authenticate, authorize('dashboard:read'), getKitchenEfficiencyHandler);

module.exports = router;
