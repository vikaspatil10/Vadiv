'use strict';
const menuItemService = require('../services/menuItem.service');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse, paginatedResponse } = require('../utils/response');

const listItemsHandler = asyncHandler(async (req, res) => {
  const { items, page, pageSize, total } = await menuItemService.listItems(req.query, req.branchId);
  return paginatedResponse(res, items, 'Menu items retrieved successfully', page, pageSize, total);
});

const createItemHandler = asyncHandler(async (req, res) => {
  const item = await menuItemService.createItem(req.body, req.user.id, req.branchId);
  return successResponse(res, item, 'Menu item created successfully', null, 201);
});

const getItemHandler = asyncHandler(async (req, res) => {
  const item = await menuItemService.getItemById(req.params.id, req.branchId);
  return successResponse(res, item, 'Menu item retrieved successfully');
});

const updateItemHandler = asyncHandler(async (req, res) => {
  const item = await menuItemService.updateItem(req.params.id, req.body, req.user.id, req.branchId);
  return successResponse(res, item, 'Menu item updated successfully');
});

const toggleAvailabilityHandler = asyncHandler(async (req, res) => {
  const item = await menuItemService.toggleAvailability(req.params.id, req.user.id, req.branchId);
  return successResponse(res, item, 'Menu item availability updated');
});

const deleteItemHandler = asyncHandler(async (req, res) => {
  const item = await menuItemService.softDeleteItem(req.params.id, req.user.id, req.branchId);
  return successResponse(res, item, 'Menu item deleted successfully');
});

const uploadImageHandler = asyncHandler(async (req, res) => {
  const result = menuItemService.uploadImage(req.file);
  return successResponse(res, result, 'Image uploaded successfully', null, 201);
});

module.exports = {
  listItemsHandler,
  createItemHandler,
  getItemHandler,
  updateItemHandler,
  toggleAvailabilityHandler,
  deleteItemHandler,
  uploadImageHandler,
};
