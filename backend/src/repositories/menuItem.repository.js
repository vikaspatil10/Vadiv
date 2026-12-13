'use strict';
const MenuItem = require('../models/MenuItem');

const findAll = async ({ branchId, categoryId, foodType, available, search, skip, pageSize }) => {
  const filter = { branchId, isDeleted: false };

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

const findById = (id, branchId) => {
  const filter = { _id: id, isDeleted: false };
  if (branchId) filter.branchId = branchId;
  return MenuItem.findOne(filter)
    .populate('categoryId', 'name')
    .populate('createdBy', 'name email')
    .lean();
};

const create = (data) => MenuItem.create(data);

const updateById = (id, update, branchId) => {
  const filter = branchId ? { _id: id, branchId, isDeleted: false } : { _id: id };
  return MenuItem.findOneAndUpdate(filter, update, { new: true, runValidators: true });
};

const softDelete = (id, deletedBy, branchId) => {
  const filter = branchId ? { _id: id, branchId, isDeleted: false } : { _id: id };
  return MenuItem.findOneAndUpdate(
    filter,
    { $set: { isDeleted: true, deletedAt: new Date(), updatedBy: deletedBy } },
    { new: true }
  );
};

const toggleAvailability = (id, available, branchId) => {
  const filter = branchId ? { _id: id, branchId, isDeleted: false } : { _id: id };
  return MenuItem.findOneAndUpdate(
    filter,
    { $set: { available } },
    { new: true, runValidators: true }
  );
};

module.exports = { findAll, findById, create, updateById, softDelete, toggleAvailability };
