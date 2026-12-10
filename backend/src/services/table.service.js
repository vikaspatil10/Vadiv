'use strict';
const tableRepo = require('../repositories/table.repository');
const { getIO } = require('../sockets/io');
const { NotFoundError, ConflictError } = require('../utils/errors');
const { parsePagination } = require('../utils/pagination');

/**
 * Table service — business logic for table management.
 * Requirements: 4.1, 4.4, 4.5, 4.6, 4.7
 */

// ─── Create Table ─────────────────────────────────────────────────────────────

/**
 * Create a new restaurant table.
 *
 * Validates that the tableNumber is unique before persisting.
 * New tables default to 'available' status.
 *
 * Requirements: 4.4
 *
 * @param {object} data
 * @param {string} data.tableNumber
 * @param {number} data.capacity
 * @param {string} [data.section]
 * @param {string} createdBy - Admin user ObjectId string
 * @returns {Promise<object>} created table document
 */
const createTable = async ({ tableNumber, capacity, section }, createdBy) => {
  // Check for duplicate tableNumber
  const existing = await tableRepo.findByTableNumber(tableNumber);
  if (existing) {
    throw new ConflictError(`Table number '${tableNumber}' already exists`);
  }

  const table = await tableRepo.create({
    tableNumber,
    capacity,
    section: section || undefined,
    createdBy,
  });

  return tableRepo.findById(table._id.toString());
};

// ─── List Tables ──────────────────────────────────────────────────────────────

/**
 * Return a paginated, optionally filtered list of tables.
 *
 * Supported query params:
 *   - page, pageSize  (pagination)
 *   - status          (filter by table status)
 *   - section         (partial match on section label)
 *
 * Requirements: 4.1
 *
 * @param {object} query - Express req.query
 * @returns {Promise<{ tables: Array, page: number, pageSize: number, total: number }>}
 */
const listTables = async (query) => {
  const { page, pageSize, skip } = parsePagination(query);
  const { status, section } = query;

  const { tables, total } = await tableRepo.findAll({
    status,
    section,
    skip,
    pageSize,
  });

  return { tables, page, pageSize, total };
};

// ─── Get Table By ID ──────────────────────────────────────────────────────────

/**
 * Retrieve a single table by its ObjectId.
 * Throws NotFoundError if the table does not exist or is soft-deleted.
 *
 * @param {string} id
 * @returns {Promise<object>}
 */
const getTableById = async (id) => {
  const table = await tableRepo.findById(id);
  if (!table) {
    throw new NotFoundError('Table');
  }
  return table;
};

// ─── Update Table ─────────────────────────────────────────────────────────────

/**
 * Update a table's tableNumber, capacity, and/or section.
 *
 * If tableNumber is being changed, validates uniqueness.
 *
 * Requirements: 4.5
 *
 * @param {string} id
 * @param {object} updates - { tableNumber?, capacity?, section? }
 * @param {string} updatedBy - Admin user ObjectId string
 * @returns {Promise<object>}
 */
const updateTable = async (id, updates, updatedBy) => {
  const table = await tableRepo.findById(id);
  if (!table) {
    throw new NotFoundError('Table');
  }

  // If tableNumber is being changed, check for duplicates
  if (updates.tableNumber && updates.tableNumber !== table.tableNumber) {
    const existing = await tableRepo.findByTableNumber(updates.tableNumber);
    if (existing) {
      throw new ConflictError(`Table number '${updates.tableNumber}' already exists`);
    }
  }

  const updated = await tableRepo.updateById(id, {
    $set: { ...updates, updatedBy },
  });

  if (!updated) {
    throw new NotFoundError('Table');
  }

  return tableRepo.findById(id);
};

// ─── Soft Delete Table ────────────────────────────────────────────────────────

/**
 * Soft-delete a table.
 * Sets isDeleted=true and deletedAt=now. Does NOT remove from DB.
 * Soft-deleted tables cannot have new orders assigned to them.
 *
 * Requirements: 4.6
 *
 * @param {string} id
 * @param {string} deletedBy - Admin user ObjectId string
 * @returns {Promise<object>}
 */
const softDeleteTable = async (id, deletedBy) => {
  const table = await tableRepo.findById(id);
  if (!table) {
    throw new NotFoundError('Table');
  }

  const deleted = await tableRepo.softDelete(id, deletedBy);
  if (!deleted) {
    throw new NotFoundError('Table');
  }

  return deleted;
};

// ─── Update Table Status ──────────────────────────────────────────────────────

/**
 * Update a table's status and broadcast a `table:status_changed` Socket.IO
 * event to all connected clients.
 *
 * This method is called internally by order.service and billing.service —
 * it is NOT exposed as a direct HTTP endpoint.
 *
 * Requirements: 4.1, 4.7
 *
 * @param {string} id     - Table ObjectId string
 * @param {string} status - One of 'available'|'occupied'|'billing'|'reserved'
 * @returns {Promise<object>} updated table document
 */
const updateTableStatus = async (id, status) => {
  const updated = await tableRepo.updateStatus(id, status);
  if (!updated) {
    throw new NotFoundError('Table');
  }

  // Emit real-time event to all connected clients (Req 4.7)
  const io = getIO();
  if (io) {
    io.emit('table:status_changed', {
      tableId: updated._id.toString(),
      status: updated.status,
    });
  }

  return updated;
};

module.exports = {
  createTable,
  listTables,
  getTableById,
  updateTable,
  softDeleteTable,
  updateTableStatus,
};
