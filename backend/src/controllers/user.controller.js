'use strict';
const userService = require('../services/user.service');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse, paginatedResponse } = require('../utils/response');
const passwordResetService = require('../services/passwordReset.service');

/**
 * User controller — thin layer that delegates to user.service and formats
 * responses using the standard JSON envelope.
 *
 * All endpoints are Admin-only (gated by authenticate + authorize in routes).
 * Requirements: 3.1 – 3.6
 */

/**
 * GET /api/v1/users
 * List users with pagination and optional filters.
 *
 * Query params: page, pageSize, role, isActive
 * Requirements: 3.6
 */
const listUsersHandler = asyncHandler(async (req, res) => {
  const { users, page, pageSize, total } = await userService.listUsers(req.query);
  return paginatedResponse(res, users, 'Users retrieved successfully', page, pageSize, total);
});

/**
 * POST /api/v1/users
 * Create a new user account.
 *
 * Body: { name, email, password, role, phone? }
 * Requirements: 2.8, 3.1, 3.2
 */
const createUserHandler = asyncHandler(async (req, res) => {
  const user = await userService.createUser(req.body, req.user.id);
  return successResponse(res, user, 'User created successfully', null, 201);
});

/**
 * GET /api/v1/users/:id
 * Get a single user by ID.
 *
 * Requirements: 3.1
 */
const getUserHandler = asyncHandler(async (req, res) => {
  const user = await userService.getUserById(req.params.id);
  return successResponse(res, user, 'User retrieved successfully');
});

/**
 * PUT /api/v1/users/:id
 * Update a user's name, email, phone, and/or role.
 *
 * Body: { name?, email?, phone?, role? }
 * Requirements: 3.3
 */
const updateUserHandler = asyncHandler(async (req, res) => {
  const user = await userService.updateUser(req.params.id, req.body, req.user.id);
  return successResponse(res, user, 'User updated successfully');
});

const resetUserPasswordHandler = asyncHandler(async (req, res) => {
  await passwordResetService.resetPassword(req.params.id, req.body.password, req.user.id);
  return successResponse(res, null, 'User password changed successfully');
});

/**
 * PATCH /api/v1/users/:id/deactivate
 * Deactivate a user account (isActive = false).
 *
 * Requirements: 3.4
 */
const deactivateUserHandler = asyncHandler(async (req, res) => {
  const user = await userService.deactivateUser(req.params.id, req.user.id);
  return successResponse(res, user, 'User deactivated successfully');
});

/**
 * DELETE /api/v1/users/:id
 * Soft-delete a user account (isDeleted = true, deletedAt = now).
 *
 * Requirements: 3.5
 */
const deleteUserHandler = asyncHandler(async (req, res) => {
  const user = await userService.softDeleteUser(req.params.id, req.user.id);
  return successResponse(res, user, 'User deleted successfully');
});

module.exports = {
  listUsersHandler,
  createUserHandler,
  getUserHandler,
  updateUserHandler,
  resetUserPasswordHandler,
  deactivateUserHandler,
  deleteUserHandler,
};
