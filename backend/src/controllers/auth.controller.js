'use strict';
const authService = require('../services/auth.service');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse } = require('../utils/response');
const { AuthorizationError } = require('../utils/errors');

/**
 * Auth controller — thin layer that delegates to auth.service and formats
 * responses using the standard JSON envelope.
 */

/**
 * POST /api/v1/auth/login
 *
 * Body: { email, password }
 * Response 200: { accessToken, refreshToken, user }
 *
 * Requirements: 1.1, 1.2, 1.7
 */
const loginHandler = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const result = await authService.login(email, password);
  return successResponse(res, result, 'Login successful');
});

/**
 * POST /api/v1/auth/refresh
 *
 * Body: { refreshToken }
 * Response 200: { accessToken }
 *
 * Requirements: 1.3, 1.4
 */
const refreshHandler = asyncHandler(async (req, res) => {
  const { refreshToken } = req.body;
  const result = await authService.refresh(refreshToken);
  return successResponse(res, result, 'Token refreshed');
});

/**
 * POST /api/v1/auth/logout
 * Requires: Bearer access token (authenticate middleware)
 *
 * Body: { refreshToken }
 * Response 200: null data
 *
 * Requirement: 1.6
 */
const logoutHandler = asyncHandler(async (req, res) => {
  const { refreshToken } = req.body;
  await authService.logout(req.user.id, refreshToken);
  return successResponse(res, null, 'Logged out successfully');
});

const changePasswordHandler = asyncHandler(async (req, res) => {
  if (req.user.role !== 'super_admin') {
    throw new AuthorizationError('Only super admin can change password here');
  }
  const { currentPassword, newPassword } = req.body;
  await authService.changePassword(req.user.id, currentPassword, newPassword);
  return successResponse(res, null, 'Password updated successfully');
});

module.exports = { loginHandler, refreshHandler, logoutHandler, changePasswordHandler };
