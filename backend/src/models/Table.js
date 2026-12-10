'use strict';
const mongoose = require('mongoose');

const tableSchema = new mongoose.Schema(
  {
    tableNumber: {
      type: String,
      required: [true, 'Table number is required'],
      unique: true,
      trim: true,
    },
    capacity: {
      type: Number,
      required: [true, 'Capacity is required'],
      min: [1, 'Capacity must be at least 1'],
    },
    section: { type: String, trim: true },
    status: {
      type: String,
      enum: ['available', 'occupied', 'billing', 'reserved'],
      default: 'available',
    },
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

tableSchema.index({ tableNumber: 1 }, { unique: true });
tableSchema.index({ status: 1, isDeleted: 1 });

const Table = mongoose.model('Table', tableSchema);
module.exports = Table;
