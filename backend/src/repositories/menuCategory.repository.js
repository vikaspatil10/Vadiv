'use strict';
const MenuCategory = require('../models/MenuCategory');

const findAll = (branchId) =>
  MenuCategory.find({ branchId, isActive: true, isDeleted: false })
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email')
    .sort({ displayOrder: 1 })
    .lean();

const findById = (id, branchId) => {
  const filter = { _id: id, isDeleted: false };
  if (branchId) filter.branchId = branchId;
  return MenuCategory.findOne(filter)
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email')
    .lean();
};

const create = (data) => MenuCategory.create(data);

const updateById = (id, update, branchId) => {
  const filter = branchId ? { _id: id, branchId, isDeleted: false } : { _id: id };
  return MenuCategory.findOneAndUpdate(filter, update, { new: true, runValidators: true });
};

const softDelete = (id, deletedBy, branchId) => {
  const filter = branchId ? { _id: id, branchId, isDeleted: false } : { _id: id };
  return MenuCategory.findOneAndUpdate(
    filter,
    { $set: { isDeleted: true, deletedAt: new Date(), updatedBy: deletedBy } },
    { new: true }
  );
};

module.exports = { findAll, findById, create, updateById, softDelete };
