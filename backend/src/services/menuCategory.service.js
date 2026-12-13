'use strict';
const menuCategoryRepo = require('../repositories/menuCategory.repository');
const { NotFoundError } = require('../utils/errors');

const createCategory = async ({ name, description, displayOrder, isActive }, createdBy, branchId) => {
  const category = await menuCategoryRepo.create({
    branchId,
    name,
    description: description || undefined,
    displayOrder: displayOrder !== undefined ? displayOrder : 0,
    isActive: isActive !== undefined ? isActive : true,
    createdBy,
  });

  return menuCategoryRepo.findById(category._id.toString(), branchId);
};

const listCategories = (branchId) => menuCategoryRepo.findAll(branchId);

const getCategoryById = async (id, branchId) => {
  const category = await menuCategoryRepo.findById(id, branchId);
  if (!category) throw new NotFoundError('Menu category');
  return category;
};

const updateCategory = async (id, updates, updatedBy, branchId) => {
  const category = await menuCategoryRepo.findById(id, branchId);
  if (!category) throw new NotFoundError('Menu category');

  const updated = await menuCategoryRepo.updateById(id, { $set: { ...updates, updatedBy } }, branchId);
  if (!updated) throw new NotFoundError('Menu category');

  return menuCategoryRepo.findById(id, branchId);
};

const softDeleteCategory = async (id, deletedBy, branchId) => {
  const category = await menuCategoryRepo.findById(id, branchId);
  if (!category) throw new NotFoundError('Menu category');

  const deleted = await menuCategoryRepo.softDelete(id, deletedBy, branchId);
  if (!deleted) throw new NotFoundError('Menu category');

  return deleted;
};

module.exports = {
  createCategory,
  listCategories,
  getCategoryById,
  updateCategory,
  softDeleteCategory,
};
