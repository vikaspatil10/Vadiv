'use strict';
const express = require('express');
const {
  generateBillHandler, getBillHandler, getByOrderIdHandler, recordPaymentHandler,
  cancelBillHandler, refundBillHandler, getReceiptHandler,
} = require('../controllers/billing.controller');
const {
  generateBillSchema, recordPaymentSchema, cancelBillSchema, refundBillSchema,
} = require('../validators/billing.validator');
const validate = require('../middlewares/validate');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');

const router = express.Router();

router.post('/bills', authenticate, authorize('billing:create'), validate(generateBillSchema), generateBillHandler);
router.get('/bills/by-order/:orderId', authenticate, authorize('billing:read'), getByOrderIdHandler);
router.get('/bills/:id', authenticate, authorize('billing:read'), getBillHandler);
router.post('/bills/:id/pay', authenticate, authorize('billing:update'), validate(recordPaymentSchema), recordPaymentHandler);
router.delete('/bills/:id', authenticate, authorize('billing:update'), validate(cancelBillSchema), cancelBillHandler);
router.post('/bills/:id/refund', authenticate, authorize('billing:refund'), validate(refundBillSchema), refundBillHandler);
router.get('/bills/:id/receipt', authenticate, authorize('billing:read'), getReceiptHandler);

module.exports = router;
