'use strict';
const Branch = require('../models/Branch');

const findAll = async ({ isActive } = {}) => {
  const filter = { isDeleted: false };
  if (typeof isActive === 'boolean') filter.isActive = isActive;

  return Branch.find(filter)
    .populate('createdBy', 'name email')
    .sort({ createdAt: 1 })
    .lean();
};

const findById = (id) =>
  Branch.findOne({ _id: id, isDeleted: false })
    .populate('createdBy', 'name email')
    .lean();

const findByCode = (code) =>
  Branch.findOne({ code: String(code).toUpperCase().trim(), isDeleted: false }).lean();

const create = (data) => Branch.create(data);

const updateById = (id, update) =>
  Branch.findOneAndUpdate({ _id: id, isDeleted: false }, update, { new: true, runValidators: true });

const softDelete = (id, deletedBy) =>
  Branch.findOneAndUpdate(
    { _id: id, isDeleted: false },
    { $set: { isDeleted: true, isActive: false, deletedAt: new Date(), updatedBy: deletedBy } },
    { new: true }
  );

module.exports = { findAll, findById, findByCode, create, updateById, softDelete };
