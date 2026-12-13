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
const requireBranch = require('../middlewares/requireBranch');
const { uploadMiddleware } = require('../services/menuItem.service');

const router = express.Router();

router.use(authenticate, requireBranch);

// POST /upload-image MUST come before /:id routes
router.post('/upload-image', authorize('menu:create'), uploadMiddleware, uploadImageHandler);

router.get('/', authorize('menu:read'), validate(listMenuItemsQuerySchema, 'query'), listItemsHandler);
router.post('/', authorize('menu:create'), validate(createMenuItemSchema), createItemHandler);
router.get('/:id', authorize('menu:read'), getItemHandler);
router.put('/:id', authorize('menu:update'), validate(updateMenuItemSchema), updateItemHandler);
router.patch('/:id/availability', authorize('menu:update'), toggleAvailabilityHandler);
router.delete('/:id', authorize('menu:delete'), deleteItemHandler);

module.exports = router;
