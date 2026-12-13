'use strict';
const express = require('express');
const {
  getSummaryHandler, getRevenueTrendHandler,
  getWaiterPerformanceHandler, getKitchenEfficiencyHandler,
} = require('../controllers/dashboard.controller');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const requireBranch = require('../middlewares/requireBranch');

const router = express.Router();

router.use(authenticate, requireBranch);

router.get('/summary', authorize('dashboard:read'), getSummaryHandler);
router.get('/revenue-trend', authorize('dashboard:read'), getRevenueTrendHandler);
router.get('/waiter-performance', authorize('dashboard:read'), getWaiterPerformanceHandler);
router.get('/kitchen-efficiency', authorize('dashboard:read'), getKitchenEfficiencyHandler);

module.exports = router;
