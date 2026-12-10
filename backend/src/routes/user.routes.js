'use strict';
const express = require('express');
const {
  listUsersHandler,
  createUserHandler,
  getUserHandler,
  updateUserHandler,
  resetUserPasswordHandler,
  deactivateUserHandler,
  deleteUserHandler,
} = require('../controllers/user.controller');
const {
  createUserSchema,
  updateUserSchema,
  listUsersQuerySchema,
  userIdParamsSchema,
  resetUserPasswordSchema,
} = require('../validators/user.validator');
const validate = require('../middlewares/validate');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const { passwordResetLimiter } = require('../middlewares/rateLimiter');

const router = express.Router();

/**
 * All user management endpoints require authentication and the 'users:read'
 * or 'users:create' / 'users:update' / 'users:delete' permission (Admin only).
 *
 * The authenticate middleware is applied globally here; individual routes
 * apply the specific permission check via authorize().
 *
 * Requirements: 2.4, 3.1 – 3.6
 */

/**
 * GET /api/v1/users
 * List users (paginated, filterable by role and isActive).
 * Requires: users:read
 * Requirement: 3.6
 */
router.get(
  '/',
  authenticate,
  authorize('users:read'),
  validate(listUsersQuerySchema, 'query'),
  listUsersHandler
);

/**
 * POST /api/v1/users
 * Create a new user account.
 * Requires: users:create
 * Requirements: 2.8, 3.1, 3.2
 */
router.post(
  '/',
  authenticate,
  authorize('users:create'),
  validate(createUserSchema),
  createUserHandler
);

/**
 * GET /api/v1/users/:id
 * Get a single user by ID.
 * Requires: users:read
 * Requirement: 3.1
 */
router.get(
  '/:id',
  authenticate,
  authorize('users:read'),
  getUserHandler
);

/**
 * PUT /api/v1/users/:id
 * Update a user's name, email, phone, and/or role.
 * Requires: users:update
 * Requirement: 3.3
 */
router.put(
  '/:id',
  authenticate,
  authorize('users:update'),
  validate(updateUserSchema),
  updateUserHandler
);

router.post(
  '/:id/password-reset',
  authenticate,
  authorize('users:update'),
  passwordResetLimiter,
  validate(userIdParamsSchema, 'params'),
  validate(resetUserPasswordSchema),
  resetUserPasswordHandler
);

/**
 * PATCH /api/v1/users/:id/deactivate
 * Deactivate a user account.
 * Requires: users:update
 * Requirement: 3.4
 */
router.patch(
  '/:id/deactivate',
  authenticate,
  authorize('users:update'),
  deactivateUserHandler
);

/**
 * DELETE /api/v1/users/:id
 * Soft-delete a user account.
 * Requires: users:delete
 * Requirement: 3.5
 */
router.delete(
  '/:id',
  authenticate,
  authorize('users:delete'),
  deleteUserHandler
);

module.exports = router;
