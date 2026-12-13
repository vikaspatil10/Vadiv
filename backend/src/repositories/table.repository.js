'use strict';
const Table = require('../models/Table');

const findAll = async ({ branchId, status, section, skip, pageSize }) => {
  const filter = { branchId, isDeleted: false };

  if (status) filter.status = status;
  if (section) filter.section = { $regex: section, $options: 'i' };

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

const findById = (id, branchId) => {
  const filter = { _id: id, isDeleted: false };
  if (branchId) filter.branchId = branchId;
  return Table.findOne(filter)
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email')
    .lean();
};

const findByTableNumber = (tableNumber, branchId) =>
  Table.findOne({ branchId, tableNumber, isDeleted: false }).lean();

const create = (data) => Table.create(data);

const updateById = (id, update, branchId) => {
  const filter = branchId ? { _id: id, branchId, isDeleted: false } : { _id: id };
  return Table.findOneAndUpdate(filter, update, { new: true, runValidators: true });
};

const softDelete = (id, deletedBy, branchId) => {
  const filter = branchId ? { _id: id, branchId, isDeleted: false } : { _id: id };
  return Table.findOneAndUpdate(
    filter,
    { $set: { isDeleted: true, deletedAt: new Date(), updatedBy: deletedBy } },
    { new: true }
  );
};

const updateStatus = (id, status, branchId) => {
  const filter = branchId ? { _id: id, branchId, isDeleted: false } : { _id: id };
  return Table.findOneAndUpdate(
    filter,
    { $set: { status } },
    { new: true, runValidators: true }
  );
};

module.exports = {
  findAll,
  findById,
  findByTableNumber,
  create,
  updateById,
  softDelete,
  updateStatus,
};
