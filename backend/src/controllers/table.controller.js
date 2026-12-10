'use strict';
const tableService = require('../services/table.service');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse, paginatedResponse } = require('../utils/response');

/**
 * Table controller — thin layer that delegates to table.service and formats
 * responses using the standard JSON envelope.
 *
 * Read endpoints (GET) are accessible to any authenticated user.
 * Write endpoints (POST, PUT, DELETE) require the 'tables:manage' permission (Admin only).
 *
 * Requirements: 4.1, 4.4, 4.5, 4.6
 */

/**
 * GET /api/v1/tables
 * List all tables with their current status (paginated, filterable).
 *
 * Query params: page, pageSize, status, section
 * Requirements: 4.1
 */
const listTablesHandler = asyncHandler(async (req, res) => {
  const { tables, page, pageSize, total } = await tableService.listTables(req.query);
  return paginatedResponse(res, tables, 'Tables retrieved successfully', page, pageSize, total);
});

/**
 * POST /api/v1/tables
 * Create a new table.
 *
 * Body: { tableNumber, capacity, section? }
 * Requirements: 4.4
 */
const createTableHandler = asyncHandler(async (req, res) => {
  const table = await tableService.createTable(req.body, req.user.id);
  return successResponse(res, table, 'Table created successfully', null, 201);
});

/**
 * GET /api/v1/tables/:id
 * Get a single table by ID.
 */
const getTableHandler = asyncHandler(async (req, res) => {
  const table = await tableService.getTableById(req.params.id);
  return successResponse(res, table, 'Table retrieved successfully');
});

/**
 * PUT /api/v1/tables/:id
 * Update a table's number, capacity, and/or section.
 *
 * Body: { tableNumber?, capacity?, section? }
 * Requirements: 4.5
 */
const updateTableHandler = asyncHandler(async (req, res) => {
  const table = await tableService.updateTable(req.params.id, req.body, req.user.id);
  return successResponse(res, table, 'Table updated successfully');
});

/**
 * DELETE /api/v1/tables/:id
 * Soft-delete a table (isDeleted = true, deletedAt = now).
 *
 * Requirements: 4.6
 */
const deleteTableHandler = asyncHandler(async (req, res) => {
  const table = await tableService.softDeleteTable(req.params.id, req.user.id);
  return successResponse(res, table, 'Table deleted successfully');
});

module.exports = {
  listTablesHandler,
  createTableHandler,
  getTableHandler,
  updateTableHandler,
  deleteTableHandler,
};
