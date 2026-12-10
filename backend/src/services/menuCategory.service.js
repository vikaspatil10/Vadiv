'use strict';
const menuCategoryRepo = require('../repositories/menuCategory.repository');
const { NotFoundError } = require('../utils/errors');

/**
 * MenuCategory service — business logic for menu category management.
 * Requirements: 5.1, 5.2, 5.3, 5.4, 5.5
 */

// ─── Create Category ──────────────────────────────────────────────────────────

/**
 * Create a new menu category.
 *
 * Requirements: 5.1
 *
 * @param {object} data
 * @param {string} data.name
 * @param {string} [data.description]
 * @param {number} [data.displayOrder]
 * @param {boolean} [data.isActive]
 * @param {string} createdBy - Admin user ObjectId string
 * @returns {Promise<object>} created category document
 */
const createCategory = async ({ name, description, displayOrder, isActive }, createdBy) => {
  const category = await menuCategoryRepo.create({
    name,
    description: description || undefined,
    displayOrder: displayOrder !== undefined ? displayOrder : 0,
    isActive: isActive !== undefined ? isActive : true,
    createdBy,
  });

  return menuCategoryRepo.findById(category._id.toString());
};

// ─── List Categories ──────────────────────────────────────────────────────────

/**
 * Return all active, non-deleted categories ordered by displayOrder ascending.
 *
 * Requirements: 5.4
 *
 * @returns {Promise<Array>}
 */
const listCategories = () => menuCategoryRepo.findAll();

// ─── Get Category By ID ───────────────────────────────────────────────────────

/**
 * Retrieve a single category by its ObjectId.
 * Throws NotFoundError if the category does not exist or is soft-deleted.
 *
 * @param {string} id
 * @returns {Promise<object>}
 */
const getCategoryById = async (id) => {
  const category = await menuCategoryRepo.findById(id);
  if (!category) {
    throw new NotFoundError('Menu category');
  }
  return category;
};

// ─── Update Category ──────────────────────────────────────────────────────────

/**
 * Update a menu category's fields.
 *
 * Requirements: 5.2
 *
 * @param {string} id
 * @param {object} updates - { name?, description?, displayOrder?, isActive? }
 * @param {string} updatedBy - Admin user ObjectId string
 * @returns {Promise<object>}
 */
const updateCategory = async (id, updates, updatedBy) => {
  const category = await menuCategoryRepo.findById(id);
  if (!category) {
    throw new NotFoundError('Menu category');
  }

  const updated = await menuCategoryRepo.updateById(id, {
    $set: { ...updates, updatedBy },
  });

  if (!updated) {
    throw new NotFoundError('Menu category');
  }

  return menuCategoryRepo.findById(id);
};

// ─── Soft Delete Category ─────────────────────────────────────────────────────

/**
 * Soft-delete a menu category.
 * Sets isDeleted=true and deletedAt=now. Does NOT remove from DB.
 * Preserves historical order data that references this category.
 *
 * Requirements: 5.2, 5.5
 *
 * @param {string} id
 * @param {string} deletedBy - Admin user ObjectId string
 * @returns {Promise<object>}
 */
const softDeleteCategory = async (id, deletedBy) => {
  const category = await menuCategoryRepo.findById(id);
  if (!category) {
    throw new NotFoundError('Menu category');
  }

  const deleted = await menuCategoryRepo.softDelete(id, deletedBy);
  if (!deleted) {
    throw new NotFoundError('Menu category');
  }

  return deleted;
};

module.exports = {
  createCategory,
  listCategories,
  getCategoryById,
  updateCategory,
  softDeleteCategory,
};
