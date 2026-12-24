'use strict';
const express = require('express');
const Joi = require('joi');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middlewares/validate');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const requireBranch = require('../middlewares/requireBranch');
const { successResponse } = require('../utils/response');
const changeReqService = require('../services/orderChangeRequest.service');

const createSchema = Joi.object({
  requestType: Joi.string().valid('update_quantity', 'remove_item', 'cancel_order').required(),
  itemId: Joi.when('requestType', {
    is: 'cancel_order',
    then: Joi.string().pattern(/^[a-f\d]{24}$/i).optional().allow(null, ''),
    otherwise: Joi.string().pattern(/^[a-f\d]{24}$/i).required(),
  }),
  requestedQuantity: Joi.when('requestType', {
    is: 'update_quantity',
    then: Joi.number().integer().min(1).required(),
    otherwise: Joi.number().integer().min(1).optional().allow(null),
  }),
  reason: Joi.string().trim().min(1).max(300).required(),
});

const reviewSchema = Joi.object({
  reviewNote: Joi.string().trim().max(300).optional().allow(''),
});

const listQuerySchema = Joi.object({
  status: Joi.string().valid('pending', 'approved', 'rejected', 'all').optional().default('pending'),
  orderId: Joi.string().pattern(/^[a-f\d]{24}$/i).optional(),
});

const router = express.Router();
router.use(authenticate, requireBranch);

router.get(
  '/',
  authorize('orders:read'),
  validate(listQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const requests = await changeReqService.listRequests(req.query, req.branchId);
    return successResponse(res, requests, 'Change requests retrieved');
  })
);

router.post(
  '/orders/:orderId',
  authorize('orders:create'),
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const created = await changeReqService.createRequest(req.params.orderId, req.body, req.user, req.branchId);
    return successResponse(res, created, 'Change request sent to Admin', null, 201);
  })
);

router.post(
  '/:id/approve',
  authorize('orders:delete'),
  validate(reviewSchema),
  asyncHandler(async (req, res) => {
    const result = await changeReqService.approveRequest(req.params.id, req.body.reviewNote, req.user, req.branchId);
    return successResponse(res, result, 'Change request approved');
  })
);

router.post(
  '/:id/reject',
  authorize('orders:delete'),
  validate(reviewSchema),
  asyncHandler(async (req, res) => {
    const result = await changeReqService.rejectRequest(req.params.id, req.body.reviewNote, req.user, req.branchId);
    return successResponse(res, result, 'Change request rejected');
  })
);

module.exports = router;
