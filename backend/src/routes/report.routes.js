'use strict';
const express = require('express');
const {
  getSalesSummaryHandler, getItemSalesHandler, getPaymentMethodsHandler,
  getCancelledOrdersHandler, getTaxReportHandler, getExceptionsReportHandler, exportReportHandler,
} = require('../controllers/report.controller');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const requireBranch = require('../middlewares/requireBranch');

const router = express.Router();

router.use(authenticate, requireBranch);

router.get('/sales-summary', authorize('reports:read'), getSalesSummaryHandler);
router.get('/item-sales', authorize('reports:read'), getItemSalesHandler);
router.get('/payment-methods', authorize('reports:read'), getPaymentMethodsHandler);
router.get('/cancelled-orders', authorize('reports:read'), getCancelledOrdersHandler);
router.get('/tax', authorize('reports:read'), getTaxReportHandler);
router.get('/exceptions', authorize('reports:read'), getExceptionsReportHandler);
router.get('/export', authorize('reports:read'), exportReportHandler);

module.exports = router;
