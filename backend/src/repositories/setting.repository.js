'use strict';
const Setting = require('../models/Setting');

const findAll = () => Setting.find({}).lean();
const findByKey = (key) => Setting.findOne({ key }).lean();
const upsert = (key, value, updatedBy) =>
  Setting.findOneAndUpdate(
    { key },
    { $set: { value, updatedBy, updatedAt: new Date() } },
    { upsert: true, new: true }
  );

module.exports = { findAll, findByKey, upsert };
