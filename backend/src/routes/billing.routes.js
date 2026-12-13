'use strict';
const express = require('express');
const {
  generateBillHandler, updateDiscountHandler, getBillHandler, getByOrderIdHandler, recordPaymentHandler,
  cancelBillHandler, refundBillHandler, getReceiptHandler,
} = require('../controllers/billing.controller');
const {
  generateBillSchema, updateDiscountSchema, recordPaymentSchema, cancelBillSchema, refundBillSchema,
} = require('../validators/billing.validator');
const validate = require('../middlewares/validate');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const requireBranch = require('../middlewares/requireBranch');

const router = express.Router();

router.use(authenticate, requireBranch);

router.post('/bills', authorize('billing:create'), validate(generateBillSchema), generateBillHandler);
router.get('/bills/by-order/:orderId', authorize('billing:read'), getByOrderIdHandler);
router.get('/bills/:id', authorize('billing:read'), getBillHandler);
router.patch('/bills/:id/discount', authorize('billing:update'), validate(updateDiscountSchema), updateDiscountHandler);
router.post('/bills/:id/pay', authorize('billing:update'), validate(recordPaymentSchema), recordPaymentHandler);
router.delete('/bills/:id', authorize('billing:update'), validate(cancelBillSchema), cancelBillHandler);
router.post('/bills/:id/refund', authorize('billing:refund'), validate(refundBillSchema), refundBillHandler);
router.get('/bills/:id/receipt', authorize('billing:read'), getReceiptHandler);

module.exports = router;
