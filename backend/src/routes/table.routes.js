'use strict';
const express = require('express');
const {
  listTablesHandler,
  createTableHandler,
  getTableHandler,
  updateTableHandler,
  deleteTableHandler,
} = require('../controllers/table.controller');
const {
  createTableSchema,
  updateTableSchema,
  listTablesQuerySchema,
} = require('../validators/table.validator');
const validate = require('../middlewares/validate');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');

const router = express.Router();

/**
 * Table management routes.
 *
 * Read endpoints (GET /, GET /:id) — any authenticated user.
 * Write endpoints (POST, PUT, DELETE) — Admin only via 'tables:create',
 * 'tables:update', 'tables:delete' permissions.
 *
 * Requirements: 4.1, 4.4, 4.5, 4.6
 */

/**
 * GET /api/v1/tables
 * List all tables with current status (paginated, filterable).
 * Requires: tables:read (any authenticated role)
 * Requirement: 4.1
 */
router.get(
  '/',
  authenticate,
  authorize('tables:read'),
  validate(listTablesQuerySchema, 'query'),
  listTablesHandler
);

/**
 * POST /api/v1/tables
 * Create a new table.
 * Requires: tables:create (Admin only)
 * Requirement: 4.4
 */
router.post(
  '/',
  authenticate,
  authorize('tables:create'),
  validate(createTableSchema),
  createTableHandler
);

/**
 * GET /api/v1/tables/:id
 * Get a single table by ID.
 * Requires: tables:read (any authenticated role)
 */
router.get(
  '/:id',
  authenticate,
  authorize('tables:read'),
  getTableHandler
);

/**
 * PUT /api/v1/tables/:id
 * Update a table's number, capacity, and/or section.
 * Requires: tables:update (Admin only)
 * Requirement: 4.5
 */
router.put(
  '/:id',
  authenticate,
  authorize('tables:update'),
  validate(updateTableSchema),
  updateTableHandler
);

/**
 * DELETE /api/v1/tables/:id
 * Soft-delete a table.
 * Requires: tables:delete (Admin only)
 * Requirement: 4.6
 */
router.delete(
  '/:id',
  authenticate,
  authorize('tables:delete'),
  deleteTableHandler
);

module.exports = router;
