'use strict';
const express = require('express');
const {
  listItemsHandler, createItemHandler, getItemHandler,
  updateItemHandler, toggleAvailabilityHandler, deleteItemHandler, uploadImageHandler,
} = require('../controllers/menuItem.controller');
const { createMenuItemSchema, updateMenuItemSchema, listMenuItemsQuerySchema } = require('../validators/menuItem.validator');
const validate = require('../middlewares/validate');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const { uploadMiddleware } = require('../services/menuItem.service');

const router = express.Router();

// POST /upload-image MUST come before /:id routes
router.post('/upload-image', authenticate, authorize('menu:create'), uploadMiddleware, uploadImageHandler);

router.get('/', authenticate, authorize('menu:read'), validate(listMenuItemsQuerySchema, 'query'), listItemsHandler);
router.post('/', authenticate, authorize('menu:create'), validate(createMenuItemSchema), createItemHandler);
router.get('/:id', authenticate, authorize('menu:read'), getItemHandler);
router.put('/:id', authenticate, authorize('menu:update'), validate(updateMenuItemSchema), updateItemHandler);
router.patch('/:id/availability', authenticate, authorize('menu:update'), toggleAvailabilityHandler);
router.delete('/:id', authenticate, authorize('menu:delete'), deleteItemHandler);

module.exports = router;
