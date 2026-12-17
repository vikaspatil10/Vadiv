'use strict';
const mongoose = require('mongoose');

const settingSchema = new mongoose.Schema(
  {
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      required: [true, 'Branch ID is required'],
    },
    key: {
      type: String,
      required: [true, 'Setting key is required'],
      trim: true,
    },
    value: {
      type: mongoose.Schema.Types.Mixed,
      required: [true, 'Setting value is required'],
    },
    description: { type: String, trim: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, createdAt: false, versionKey: false }
);

settingSchema.index({ branchId: 1, key: 1 }, { unique: true });

const Setting = mongoose.model('Setting', settingSchema);
module.exports = Setting;
