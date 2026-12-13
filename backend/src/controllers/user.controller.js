'use strict';
const userService = require('../services/user.service');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse, paginatedResponse } = require('../utils/response');
const passwordResetService = require('../services/passwordReset.service');

const getActor = (req) => ({
  id: req.user.id,
  role: req.user.role,
  branchId: req.branchId,
  effectiveBranchId: req.branchId,
});

const listRolesHandler = asyncHandler(async (req, res) => {
  const roles = await userService.listRoles(req.user.role);
  return successResponse(res, roles, 'Roles retrieved successfully');
});

const listUsersHandler = asyncHandler(async (req, res) => {
  const { users, page, pageSize, total } = await userService.listUsers(req.query, getActor(req));
  return paginatedResponse(res, users, 'Users retrieved successfully', page, pageSize, total);
});

const createUserHandler = asyncHandler(async (req, res) => {
  const user = await userService.createUser(req.body, getActor(req));
  return successResponse(res, user, 'User created successfully', null, 201);
});

const getUserHandler = asyncHandler(async (req, res) => {
  const user = await userService.getUserById(req.params.id, getActor(req));
  return successResponse(res, user, 'User retrieved successfully');
});

const updateUserHandler = asyncHandler(async (req, res) => {
  const user = await userService.updateUser(req.params.id, req.body, getActor(req));
  return successResponse(res, user, 'User updated successfully');
});

const resetUserPasswordHandler = asyncHandler(async (req, res) => {
  await passwordResetService.resetPassword(req.params.id, req.body.password, getActor(req));
  return successResponse(res, null, 'User password changed successfully');
});

const deactivateUserHandler = asyncHandler(async (req, res) => {
  const user = await userService.deactivateUser(req.params.id, getActor(req));
  return successResponse(res, user, 'User deactivated successfully');
});

const deleteUserHandler = asyncHandler(async (req, res) => {
  const user = await userService.softDeleteUser(req.params.id, getActor(req));
  return successResponse(res, user, 'User deleted successfully');
});

module.exports = {
  listRolesHandler,
  listUsersHandler,
  createUserHandler,
  getUserHandler,
  updateUserHandler,
  resetUserPasswordHandler,
  deactivateUserHandler,
  deleteUserHandler,
};
