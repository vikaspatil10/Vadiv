'use strict';
const menuCategoryService = require('../services/menuCategory.service');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse } = require('../utils/response');

/**
 * MenuCategory controller — thin layer that delegates to menuCategory.service
 * and formats responses using the standard JSON envelope.
 *
 * Read endpoints (GET) are accessible to any authenticated user.
 * Write endpoints (POST, PUT, DELETE) require Admin-only permissions.
 *
 * Requirements: 5.1, 5.2, 5.3, 5.4, 5.5
 */

/**
 * GET /api/v1/menu/categories
 * List all active categories ordered by displayOrder.
 *
 * Requirements: 5.4
 */
const listCategoriesHandler = asyncHandler(async (req, res) => {
  const categories = await menuCategoryService.listCategories();
  return successResponse(res, categories, 'Menu categories retrieved successfully');
});

/**
 * POST /api/v1/menu/categories
 * Create a new menu category.
 *
 * Body: { name, description?, displayOrder?, isActive? }
 * Requirements: 5.1
 */
const createCategoryHandler = asyncHandler(async (req, res) => {
  const category = await menuCategoryService.createCategory(req.body, req.user.id);
  return successResponse(res, category, 'Menu category created successfully', null, 201);
});

/**
 * GET /api/v1/menu/categories/:id
 * Get a single menu category by ID.
 */
const getCategoryHandler = asyncHandler(async (req, res) => {
  const category = await menuCategoryService.getCategoryById(req.params.id);
  return successResponse(res, category, 'Menu category retrieved successfully');
});

/**
 * PUT /api/v1/menu/categories/:id
 * Update a menu category's fields.
 *
 * Body: { name?, description?, displayOrder?, isActive? }
 * Requirements: 5.2
 */
const updateCategoryHandler = asyncHandler(async (req, res) => {
  const category = await menuCategoryService.updateCategory(req.params.id, req.body, req.user.id);
  return successResponse(res, category, 'Menu category updated successfully');
});

/**
 * DELETE /api/v1/menu/categories/:id
 * Soft-delete a menu category (isDeleted = true, deletedAt = now).
 *
 * Requirements: 5.2, 5.5
 */
const deleteCategoryHandler = asyncHandler(async (req, res) => {
  const category = await menuCategoryService.softDeleteCategory(req.params.id, req.user.id);
  return successResponse(res, category, 'Menu category deleted successfully');
});

module.exports = {
  listCategoriesHandler,
  createCategoryHandler,
  getCategoryHandler,
  updateCategoryHandler,
  deleteCategoryHandler,
};
