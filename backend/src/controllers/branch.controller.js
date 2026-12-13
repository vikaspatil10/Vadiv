'use strict';
const branchService = require('../services/branch.service');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse } = require('../utils/response');

const listBranchesHandler = asyncHandler(async (req, res) => {
  const branches = await branchService.listBranches(req.query);
  return successResponse(res, branches, 'Branches retrieved successfully');
});

const getBranchHandler = asyncHandler(async (req, res) => {
  const branch = await branchService.getBranchById(req.params.id);
  return successResponse(res, branch, 'Branch retrieved successfully');
});

const createBranchHandler = asyncHandler(async (req, res) => {
  const branch = await branchService.createBranch(req.body, req.user.id);
  return successResponse(res, branch, 'Branch created successfully', null, 201);
});

const updateBranchHandler = asyncHandler(async (req, res) => {
  const branch = await branchService.updateBranch(req.params.id, req.body, req.user.id);
  return successResponse(res, branch, 'Branch updated successfully');
});

const deleteBranchHandler = asyncHandler(async (req, res) => {
  const branch = await branchService.softDeleteBranch(req.params.id, req.user.id);
  return successResponse(res, branch, 'Branch deleted successfully');
});

module.exports = {
  listBranchesHandler,
  getBranchHandler,
  createBranchHandler,
  updateBranchHandler,
  deleteBranchHandler,
};
