'use strict';
const MenuItem = require('../models/MenuItem');

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const findAll = async ({ branchId, categoryId, foodType, available, search, skip, pageSize }) => {
  const filter = { branchId, isDeleted: false };

  if (categoryId) filter.categoryId = categoryId;
  if (foodType) filter.foodType = foodType;
  if (typeof available === 'boolean') filter.available = available;

  const trimmedSearch = typeof search === 'string' ? search.trim() : '';
  if (trimmedSearch) {
    const terms = trimmedSearch.split(/\s+/).filter(Boolean);
    if (terms.length === 1) {
      const regex = new RegExp(escapeRegex(terms[0]), 'i');
      filter.$or = [{ name: regex }, { description: regex }];
    } else if (terms.length > 1) {
      filter.$and = terms.map((term) => {
        const regex = new RegExp(escapeRegex(term), 'i');
        return { $or: [{ name: regex }, { description: regex }] };
      });
    }
  }

  const [items, total] = await Promise.all([
    MenuItem.find(filter)
      .sort({ createdAt: -1 })
      .populate('categoryId', 'name')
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
    .lean();
};

const findByIds = (ids, branchId) => {
  const filter = { _id: { $in: ids }, isDeleted: false };
  if (branchId) filter.branchId = branchId;
  return MenuItem.find(filter)
    .select('name price gstRate gstType parcelCharge foodType available')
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

module.exports = { findAll, findById, findByIds, create, updateById, softDelete, toggleAvailability };
