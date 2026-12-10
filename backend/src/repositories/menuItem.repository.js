'use strict';
const MenuItem = require('../models/MenuItem');

/**
 * MenuItem repository — all Mongoose queries for the menuItems collection.
 * No business logic here; only data access.
 */

/**
 * Find all non-deleted menu items with optional filters and pagination.
 * Supports text search on name/description.
 *
 * @param {object} options
 * @param {string} [options.categoryId]
 * @param {string} [options.foodType]
 * @param {boolean} [options.available]
 * @param {string} [options.search]     - text search query
 * @param {number} options.skip
 * @param {number} options.pageSize
 * @returns {Promise<{ items: Array, total: number }>}
 */
const findAll = async ({ categoryId, foodType, available, search, skip, pageSize }) => {
  const filter = { isDeleted: false };

  if (categoryId) filter.categoryId = categoryId;
  if (foodType) filter.foodType = foodType;
  if (typeof available === 'boolean') filter.available = available;

  let query;
  if (search) {
    filter.$text = { $search: search };
    query = MenuItem.find(filter, { score: { $meta: 'textScore' } })
      .sort({ score: { $meta: 'textScore' } });
  } else {
    query = MenuItem.find(filter).sort({ createdAt: -1 });
  }

  const [items, total] = await Promise.all([
    query
      .populate('categoryId', 'name')
      .populate('createdBy', 'name email')
      .skip(skip)
      .limit(pageSize)
      .lean(),
    MenuItem.countDocuments(filter),
  ]);

  return { items, total };
};

/**
 * Find a single non-deleted menu item by ObjectId.
 * @param {string} id
 * @returns {Promise<object|null>}
 */
const findById = (id) =>
  MenuItem.findOne({ _id: id, isDeleted: false })
    .populate('categoryId', 'name')
    .populate('createdBy', 'name email')
    .lean();

/**
 * Create a new menu item document.
 * @param {object} data
 * @returns {Promise<object>}
 */
const create = (data) => MenuItem.create(data);

/**
 * Update a menu item by ID.
 * @param {string} id
 * @param {object} update - MongoDB update operators
 * @returns {Promise<object|null>}
 */
const updateById = (id, update) =>
  MenuItem.findByIdAndUpdate(id, update, { new: true, runValidators: true });

/**
 * Soft-delete a menu item.
 * @param {string} id
 * @param {string} deletedBy
 * @returns {Promise<object|null>}
 */
const softDelete = (id, deletedBy) =>
  MenuItem.findByIdAndUpdate(
    id,
    { $set: { isDeleted: true, deletedAt: new Date(), updatedBy: deletedBy } },
    { new: true }
  );

/**
 * Toggle the available field of a menu item.
 * @param {string} id
 * @param {boolean} available
 * @returns {Promise<object|null>}
 */
const toggleAvailability = (id, available) =>
  MenuItem.findByIdAndUpdate(
    id,
    { $set: { available } },
    { new: true, runValidators: true }
  );

module.exports = { findAll, findById, create, updateById, softDelete, toggleAvailability };
