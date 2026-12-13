'use strict';
const Setting = require('../models/Setting');

const findAll = (branchId) => Setting.find({ branchId }).lean();
const findByKey = (branchId, key) => Setting.findOne({ branchId, key }).lean();
const upsert = (branchId, key, value, updatedBy, description) => {
  const setFields = { value, updatedBy, updatedAt: new Date() };
  if (description !== undefined) setFields.description = description;
  return Setting.findOneAndUpdate(
    { branchId, key },
    { $set: setFields, $setOnInsert: { branchId, key } },
    { upsert: true, new: true }
  );
};

module.exports = { findAll, findByKey, upsert };
