'use strict';
const MenuCategory = require('../models/MenuCategory');

/**
 * MenuCategory repository — all Mongoose queries for the menuCategories collection.
 * No business logic here; only data access.
 */

/**
 * Find all active, non-deleted categories sorted by displayOrder ascending.
 *
 * Requirements: 5.4
 *
 * @returns {Promise<Array>}
 */
const findAll = () =>
  MenuCategory.find({ isActive: true, isDeleted: false })
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email')
    .sort({ displayOrder: 1 })
    .lean();

/**
 * Find a single non-deleted category by its ObjectId.
 *
 * @param {string} id
 * @returns {Promise<object|null>}
 */
const findById = (id) =>
  MenuCategory.findOne({ _id: id, isDeleted: false })
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email')
    .lean();

/**
 * Create a new menu category document.
 *
 * @param {object} data - fields matching the MenuCategory schema
 * @returns {Promise<object>}
 */
const create = (data) => MenuCategory.create(data);

/**
 * Update a menu category by ID using a MongoDB update expression.
 * Returns the updated document.
 *
 * @param {string} id
 * @param {object} update - MongoDB update operators (e.g. { $set: {...} })
 * @returns {Promise<object|null>}
 */
const updateById = (id, update) =>
  MenuCategory.findByIdAndUpdate(id, update, { new: true, runValidators: true });

/**
 * Soft-delete a category by setting isDeleted=true and deletedAt=now.
 * Does NOT remove the document from the database.
 *
 * Requirements: 5.5
 *
 * @param {string} id
 * @param {string} deletedBy - actor user ObjectId string
 * @returns {Promise<object|null>}
 */
const softDelete = (id, deletedBy) =>
  MenuCategory.findByIdAndUpdate(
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

module.exports = {
  findAll,
  findById,
  create,
  updateById,
  softDelete,
};
