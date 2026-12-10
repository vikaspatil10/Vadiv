'use strict';
const billingService = require('../services/billing.service');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse } = require('../utils/response');

const generateBillHandler = asyncHandler(async (req, res) => {
  const bill = await billingService.generateBill(req.body, req.user.id);
  return successResponse(res, bill, 'Bill generated successfully', null, 201);
});

const getBillHandler = asyncHandler(async (req, res) => {
  const bill = await billingService.getBillById(req.params.id);
  return successResponse(res, bill, 'Bill retrieved successfully');
});

const getByOrderIdHandler = asyncHandler(async (req, res) => {
  const bill = await billingService.getBillByOrderId(req.params.orderId);
  return successResponse(res, bill, 'Bill retrieved successfully');
});

const recordPaymentHandler = asyncHandler(async (req, res) => {
  const bill = await billingService.recordPayment(req.params.id, req.body, req.user.id);
  return successResponse(res, bill, 'Payment recorded successfully');
});

const cancelBillHandler = asyncHandler(async (req, res) => {
  const bill = await billingService.cancelBill(req.params.id, req.body, req.user.id);
  return successResponse(res, bill, 'Bill cancelled successfully');
});

const refundBillHandler = asyncHandler(async (req, res) => {
  const bill = await billingService.refundBill(req.params.id, req.body, req.user.id);
  return successResponse(res, bill, 'Bill refunded successfully');
});

const getReceiptHandler = asyncHandler(async (req, res) => {
  const receipt = await billingService.getReceiptPayload(req.params.id);
  return successResponse(res, receipt, 'Receipt retrieved successfully');
});

module.exports = {
  generateBillHandler,
  getBillHandler,
  getByOrderIdHandler,
  recordPaymentHandler,
  cancelBillHandler,
  refundBillHandler,
  getReceiptHandler,
};
