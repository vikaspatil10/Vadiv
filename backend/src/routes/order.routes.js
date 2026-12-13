'use strict';
const express = require('express');
const {
  listOrdersHandler, createOrderHandler, getOrderHandler,
  updateOrderStatusHandler, addItemsHandler, updateItemHandler,
  cancelItemHandler, splitOrderHandler, cancelOrderHandler,
} = require('../controllers/order.controller');
const {
  createOrderSchema, addItemsSchema, updateItemSchema,
  updateStatusSchema, splitOrderSchema, cancelOrderSchema, listOrdersQuerySchema,
} = require('../validators/order.validator');
const validate = require('../middlewares/validate');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const requireBranch = require('../middlewares/requireBranch');

const router = express.Router();

router.use(authenticate, requireBranch);

router.get('/', authorize('orders:read'), validate(listOrdersQuerySchema, 'query'), listOrdersHandler);
router.post('/', authorize('orders:create'), validate(createOrderSchema), createOrderHandler);
router.get('/:id', authorize('orders:read'), getOrderHandler);
router.patch('/:id/status', authorize('orders:update'), validate(updateStatusSchema), updateOrderStatusHandler);
router.post('/:id/items', authorize('orders:create'), validate(addItemsSchema), addItemsHandler);
router.patch('/:id/items/:itemId', authorize('orders:update'), validate(updateItemSchema), updateItemHandler);
router.delete('/:id/items/:itemId', authorize('orders:update'), cancelItemHandler);
router.post('/:id/split', authorize('orders:create'), validate(splitOrderSchema), splitOrderHandler);
router.delete('/:id', authorize('orders:delete'), validate(cancelOrderSchema), cancelOrderHandler);

module.exports = router;
