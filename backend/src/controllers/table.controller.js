'use strict';
const tableService = require('../services/table.service');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse, paginatedResponse } = require('../utils/response');

const listTablesHandler = asyncHandler(async (req, res) => {
  const { tables, page, pageSize, total } = await tableService.listTables(req.query, req.branchId);
  return paginatedResponse(res, tables, 'Tables retrieved successfully', page, pageSize, total);
});

const createTableHandler = asyncHandler(async (req, res) => {
  const table = await tableService.createTable(req.body, req.user.id, req.branchId);
  return successResponse(res, table, 'Table created successfully', null, 201);
});

const getTableHandler = asyncHandler(async (req, res) => {
  const table = await tableService.getTableById(req.params.id, req.branchId);
  return successResponse(res, table, 'Table retrieved successfully');
});

const updateTableHandler = asyncHandler(async (req, res) => {
  const table = await tableService.updateTable(req.params.id, req.body, req.user.id, req.branchId);
  return successResponse(res, table, 'Table updated successfully');
});

const deleteTableHandler = asyncHandler(async (req, res) => {
  const table = await tableService.softDeleteTable(req.params.id, req.user.id, req.branchId);
  return successResponse(res, table, 'Table deleted successfully');
});

module.exports = {
  listTablesHandler,
  createTableHandler,
  getTableHandler,
  updateTableHandler,
  deleteTableHandler,
};
