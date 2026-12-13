'use strict';
const Joi = require('joi');

const generateBillSchema = Joi.object({
  orderId: Joi.string().pattern(/^[a-f\d]{24}$/i).required(),
  discountType: Joi.string().valid('percentage', 'fixed', 'none').optional().default('none'),
  discountValue: Joi.number().min(0).optional().default(0),
});

const updateDiscountSchema = Joi.object({
  discountType: Joi.string().valid('percentage', 'fixed', 'none').required(),
  discountValue: Joi.number().min(0).optional().default(0),
});

const paymentTransactionSchema = Joi.object({
  method: Joi.string().valid('cash', 'card', 'upi').required(),
  amount: Joi.number().min(0.01).required(),
  reference: Joi.string().optional().allow(''),
});

const recordPaymentSchema = Joi.object({
  transactions: Joi.array().items(paymentTransactionSchema).min(1).required(),
});

const cancelBillSchema = Joi.object({
  reason: Joi.string().min(1).required(),
});

const refundBillSchema = Joi.object({
  refundAmount: Joi.number().min(0.01).required(),
  refundReason: Joi.string().min(1).required(),
});

module.exports = {
  generateBillSchema,
  updateDiscountSchema,
  recordPaymentSchema,
  cancelBillSchema,
  refundBillSchema,
};
