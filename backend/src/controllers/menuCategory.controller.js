'use strict';
const menuCategoryService = require('../services/menuCategory.service');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse } = require('../utils/response');

const listCategoriesHandler = asyncHandler(async (req, res) => {
  const categories = await menuCategoryService.listCategories(req.branchId);
  return successResponse(res, categories, 'Menu categories retrieved successfully');
});

const createCategoryHandler = asyncHandler(async (req, res) => {
  const category = await menuCategoryService.createCategory(req.body, req.user.id, req.branchId);
  return successResponse(res, category, 'Menu category created successfully', null, 201);
});

const getCategoryHandler = asyncHandler(async (req, res) => {
  const category = await menuCategoryService.getCategoryById(req.params.id, req.branchId);
  return successResponse(res, category, 'Menu category retrieved successfully');
});

const updateCategoryHandler = asyncHandler(async (req, res) => {
  const category = await menuCategoryService.updateCategory(req.params.id, req.body, req.user.id, req.branchId);
  return successResponse(res, category, 'Menu category updated successfully');
});

const deleteCategoryHandler = asyncHandler(async (req, res) => {
  const category = await menuCategoryService.softDeleteCategory(req.params.id, req.user.id, req.branchId);
  return successResponse(res, category, 'Menu category deleted successfully');
});

module.exports = {
  listCategoriesHandler,
  createCategoryHandler,
  getCategoryHandler,
  updateCategoryHandler,
  deleteCategoryHandler,
};
