'use strict';
const Table = require('../models/Table');

/**
 * Table repository — all Mongoose queries for the tables collection.
 * No business logic here; only data access.
 */

/**
 * Find all non-deleted tables with optional filters and pagination.
 *
 * @param {object} options
 * @param {string} [options.status]   - Filter by table status
 * @param {string} [options.section]  - Filter by section label
 * @param {number} options.skip       - Documents to skip
 * @param {number} options.pageSize   - Max documents to return
 * @returns {Promise<{ tables: Array, total: number }>}
 */
const findAll = async ({ status, section, skip, pageSize }) => {
  const filter = { isDeleted: false };

  if (status) {
    filter.status = status;
  }

  if (section) {
    filter.section = { $regex: section, $options: 'i' };
  }

  const [tables, total] = await Promise.all([
    Table.find(filter)
      .populate('createdBy', 'name email')
      .populate('updatedBy', 'name email')
      .skip(skip)
      .limit(pageSize)
      .sort({ tableNumber: 1 })
      .lean(),
    Table.countDocuments(filter),
  ]);

  return { tables, total };
};

/**
 * Find a single non-deleted table by its ObjectId.
 * @param {string} id
 * @returns {Promise<object|null>}
 */
const findById = (id) =>
  Table.findOne({ _id: id, isDeleted: false })
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email')
    .lean();

/**
 * Find a table by its unique tableNumber (excluding soft-deleted).
 * @param {string} tableNumber
 * @returns {Promise<object|null>}
 */
const findByTableNumber = (tableNumber) =>
  Table.findOne({ tableNumber, isDeleted: false }).lean();

/**
 * Create a new table document.
 * @param {object} data - fields matching the Table schema
 * @returns {Promise<object>}
 */
const create = (data) => Table.create(data);

/**
 * Update a table by ID using a MongoDB update expression.
 * Returns the updated document.
 * @param {string} id
 * @param {object} update - MongoDB update operators (e.g. { $set: {...} })
 * @returns {Promise<object|null>}
 */
const updateById = (id, update) =>
  Table.findByIdAndUpdate(id, update, { new: true, runValidators: true });

/**
 * Soft-delete a table by setting isDeleted=true and deletedAt=now.
 * Does NOT remove the document from the database.
 * @param {string} id
 * @param {string} deletedBy - actor user ObjectId
 * @returns {Promise<object|null>}
 */
const softDelete = (id, deletedBy) =>
  Table.findByIdAndUpdate(
    id,
    {
      $set: {
        isDeleted: true,
        deletedAt: new Date(),
        updatedBy: deletedBy,
      },
    },
    { new: true }
  );

/**
 * Update only the status field of a table.
 * Used internally by order.service and billing.service.
 * @param {string} id
 * @param {string} status - one of 'available'|'occupied'|'billing'|'reserved'
 * @returns {Promise<object|null>}
 */
const updateStatus = (id, status) =>
  Table.findByIdAndUpdate(
    id,
    { $set: { status } },
    { new: true, runValidators: true }
  );

module.exports = {
  findAll,
  findById,
  findByTableNumber,
  create,
  updateById,
  softDelete,
  updateStatus,
};
