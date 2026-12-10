'use strict';
const express = require('express');
const {
  listCategoriesHandler,
  createCategoryHandler,
  getCategoryHandler,
  updateCategoryHandler,
  deleteCategoryHandler,
} = require('../controllers/menuCategory.controller');
const {
  createCategorySchema,
  updateCategorySchema,
} = require('../validators/menuCategory.validator');
const validate = require('../middlewares/validate');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');

const router = express.Router();

/**
 * Menu category management routes.
 * Mounted at /api/v1/menu/categories (via index.js → /menu/categories).
 *
 * Read endpoints (GET /, GET /:id) — any authenticated user (menu:read).
 * Write endpoints (POST, PUT, DELETE) — Admin only.
 *
 * Requirements: 5.1, 5.2, 5.3, 5.4, 5.5
 */

/**
 * GET /api/v1/menu/categories
 * List all active categories ordered by displayOrder.
 * Requires: menu:read (any authenticated role)
 * Requirement: 5.4
 */
router.get(
  '/',
  authenticate,
  authorize('menu:read'),
  listCategoriesHandler
);

/**
 * POST /api/v1/menu/categories
 * Create a new menu category.
 * Requires: menu:create (Admin only)
 * Requirement: 5.1
 */
router.post(
  '/',
  authenticate,
  authorize('menu:create'),
  validate(createCategorySchema),
  createCategoryHandler
);

/**
 * GET /api/v1/menu/categories/:id
 * Get a single menu category by ID.
 * Requires: menu:read (any authenticated role)
 */
router.get(
  '/:id',
  authenticate,
  authorize('menu:read'),
  getCategoryHandler
);

/**
 * PUT /api/v1/menu/categories/:id
 * Update a menu category's fields.
 * Requires: menu:update (Admin only)
 * Requirement: 5.2
 */
router.put(
  '/:id',
  authenticate,
  authorize('menu:update'),
  validate(updateCategorySchema),
  updateCategoryHandler
);

/**
 * DELETE /api/v1/menu/categories/:id
 * Soft-delete a menu category.
 * Requires: menu:delete (Admin only)
 * Requirements: 5.2, 5.5
 */
router.delete(
  '/:id',
  authenticate,
  authorize('menu:delete'),
  deleteCategoryHandler
);

module.exports = router;
