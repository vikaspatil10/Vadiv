'use strict';
const mongoose = require('mongoose');

const menuCategorySchema = new mongoose.Schema(
  {
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      required: [true, 'Branch ID is required'],
    },
    name: { type: String, required: [true, 'Category name is required'], trim: true },
    description: { type: String, trim: true },
    displayOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false }
);

menuCategorySchema.index({ branchId: 1, isActive: 1, isDeleted: 1, displayOrder: 1 });

const MenuCategory = mongoose.model('MenuCategory', menuCategorySchema);
module.exports = MenuCategory;
