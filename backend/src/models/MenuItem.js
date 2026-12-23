'use strict';
const mongoose = require('mongoose');

const menuItemSchema = new mongoose.Schema(
  {
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      required: [true, 'Branch ID is required'],
    },
    name: { type: String, required: [true, 'Item name is required'], trim: true },
    description: { type: String, trim: true },
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MenuCategory',
      required: [true, 'Category is required'],
    },
    price: {
      type: Number,
      required: [true, 'Price is required'],
      min: [0, 'Price cannot be negative'],
    },
    foodType: {
      type: String,
      enum: ['veg', 'non-veg', 'vegan'],
      required: [true, 'Food type is required'],
    },
    available: { type: Boolean, default: true },
    imageUrl: { type: String },
    gstRate: {
      type: Number,
      required: [true, 'GST rate is required'],
      min: [0, 'GST rate cannot be negative'],
      max: [1, 'GST rate cannot exceed 1 (100%)'],
    },
    gstType: {
      type: String,
      enum: ['exclusive', 'inclusive', 'none'],
      default: 'inclusive',
    },
    parcelCharge: {
      type: Number,
      default: 0,
      min: [0, 'Parcel charge cannot be negative'],
    },
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false }
);

menuItemSchema.index({ branchId: 1, categoryId: 1 });
menuItemSchema.index({ branchId: 1, isDeleted: 1, createdAt: -1 });
menuItemSchema.index({ branchId: 1, available: 1, isDeleted: 1 });

const MenuItem = mongoose.model('MenuItem', menuItemSchema);
module.exports = MenuItem;
