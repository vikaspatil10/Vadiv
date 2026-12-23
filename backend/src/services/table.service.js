'use strict';
const tableRepo = require('../repositories/table.repository');
const orderRepo = require('../repositories/order.repository');
const { emitToBranch } = require('../sockets/io');
const { NotFoundError, ConflictError } = require('../utils/errors');
const { parsePagination } = require('../utils/pagination');

const createTable = async ({ tableNumber, capacity, section }, createdBy, branchId) => {
  const existing = await tableRepo.findByTableNumber(tableNumber, branchId);
  if (existing) {
    throw new ConflictError(`Table number '${tableNumber}' already exists in this branch`);
  }

  const table = await tableRepo.create({
    branchId,
    tableNumber,
    capacity,
    section: section || undefined,
    createdBy,
  });

  return tableRepo.findById(table._id.toString(), branchId);
};

const listTables = async (query, branchId) => {
  const { page, pageSize, skip } = parsePagination(query);
  const { status, section } = query;

  const { tables, total } = await tableRepo.findAll({
    branchId,
    status,
    section,
    skip,
    pageSize,
  });

  return { tables, page, pageSize, total };
};

const getTableById = async (id, branchId) => {
  const table = await tableRepo.findById(id, branchId);
  if (!table) throw new NotFoundError('Table');
  return table;
};

const updateTable = async (id, updates, updatedBy, branchId) => {
  const table = await tableRepo.findById(id, branchId);
  if (!table) throw new NotFoundError('Table');

  if (updates.tableNumber && updates.tableNumber !== table.tableNumber) {
    const existing = await tableRepo.findByTableNumber(updates.tableNumber, branchId);
    if (existing) {
      throw new ConflictError(`Table number '${updates.tableNumber}' already exists in this branch`);
    }
  }

  const updated = await tableRepo.updateById(id, { $set: { ...updates, updatedBy } }, branchId);
  if (!updated) throw new NotFoundError('Table');

  return tableRepo.findById(id, branchId);
};

const softDeleteTable = async (id, deletedBy, branchId) => {
  const table = await tableRepo.findById(id, branchId);
  if (!table) throw new NotFoundError('Table');

  const activeOrders = await orderRepo.findActiveByTableId(id, branchId);
  if (activeOrders && activeOrders.length > 0) {
    throw new ConflictError('Cannot delete a table with active orders');
  }

  const deleted = await tableRepo.softDelete(id, deletedBy, branchId);
  if (!deleted) throw new NotFoundError('Table');

  return deleted;
};

const updateTableStatus = async (id, status, branchId) => {
  const updated = await tableRepo.updateStatus(id, status, branchId);
  if (!updated) throw new NotFoundError('Table');

  emitToBranch(updated.branchId || branchId, 'table:status_changed', {
    tableId: updated._id.toString(),
    status: updated.status,
  });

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
