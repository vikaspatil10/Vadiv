'use strict';
const express = require('express');
const {
  getSalesSummaryHandler, getItemSalesHandler, getPaymentMethodsHandler,
  getCancelledOrdersHandler, getTaxReportHandler, exportReportHandler,
} = require('../controllers/report.controller');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');

const router = express.Router();

router.get('/sales-summary', authenticate, authorize('reports:read'), getSalesSummaryHandler);
router.get('/item-sales', authenticate, authorize('reports:read'), getItemSalesHandler);
router.get('/payment-methods', authenticate, authorize('reports:read'), getPaymentMethodsHandler);
router.get('/cancelled-orders', authenticate, authorize('reports:read'), getCancelledOrdersHandler);
router.get('/tax', authenticate, authorize('reports:read'), getTaxReportHandler);
router.get('/export', authenticate, authorize('reports:read'), exportReportHandler);

module.exports = router;
