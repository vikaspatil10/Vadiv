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

const router = express.Router();

router.get('/', authenticate, authorize('orders:read'), validate(listOrdersQuerySchema, 'query'), listOrdersHandler);
router.post('/', authenticate, authorize('orders:create'), validate(createOrderSchema), createOrderHandler);
router.get('/:id', authenticate, authorize('orders:read'), getOrderHandler);
router.patch('/:id/status', authenticate, authorize('orders:update'), validate(updateStatusSchema), updateOrderStatusHandler);
router.post('/:id/items', authenticate, authorize('orders:create'), validate(addItemsSchema), addItemsHandler);
router.patch('/:id/items/:itemId', authenticate, authorize('orders:update'), validate(updateItemSchema), updateItemHandler);
router.delete('/:id/items/:itemId', authenticate, authorize('orders:update'), cancelItemHandler);
router.post('/:id/split', authenticate, authorize('orders:create'), validate(splitOrderSchema), splitOrderHandler);
router.delete('/:id', authenticate, authorize('orders:delete'), validate(cancelOrderSchema), cancelOrderHandler);

module.exports = router;
