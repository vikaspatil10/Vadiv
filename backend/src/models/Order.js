'use strict';
const mongoose = require('mongoose');

const menuItemSnapshotSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    price: { type: Number, required: true },
    gstRate: { type: Number, required: true },
    gstType: { type: String, enum: ['exclusive', 'inclusive', 'none'], default: 'inclusive' },
    parcelCharge: { type: Number, default: 0, min: 0 },
    foodType: { type: String, required: true },
  },
  { _id: false }
);

const orderItemSchema = new mongoose.Schema(
  {
    menuItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MenuItem',
      required: [true, 'Menu item ID is required'],
    },
    menuItemSnapshot: {
      type: menuItemSnapshotSchema,
      required: [true, 'Menu item snapshot is required'],
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required'],
      min: [1, 'Quantity must be at least 1'],
    },
    specialInstructions: {
      type: String,
      maxlength: [200, 'Special instructions cannot exceed 200 characters'],
      trim: true,
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'preparing', 'ready', 'served', 'cancelled'],
      default: 'pending',
    },
  },
  { _id: true, versionKey: false }
);

const orderSchema = new mongoose.Schema(
  {
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      required: [true, 'Branch ID is required'],
    },
    orderNumber: {
      type: String,
      required: [true, 'Order number is required'],
      trim: true,
    },
    orderType: {
      type: String,
      enum: ['dine_in', 'parcel'],
      default: 'dine_in',
    },
    tableId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Table',
      default: null,
    },
    shareLabel: {
      type: String,
      trim: true,
      maxlength: 40,
    },
    waiterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Waiter ID is required'],
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'preparing', 'ready', 'served', 'completed', 'cancelled'],
      default: 'pending',
    },
    items: [orderItemSchema],
    parentOrderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
    idempotencyKey: { type: String },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    cancellationReason: { type: String, trim: true },
    cancelledAt: { type: Date },
    completedAt: { type: Date },
    occupiedDurationMs: { type: Number },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false }
);

orderSchema.index({ branchId: 1, tableId: 1 });
orderSchema.index({ branchId: 1, status: 1, createdAt: -1 });
orderSchema.index({ branchId: 1, createdAt: -1 });
orderSchema.index({ branchId: 1, waiterId: 1 });
orderSchema.index({ branchId: 1, orderNumber: 1 }, { unique: true });
orderSchema.index(
  { branchId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

const Order = mongoose.model('Order', orderSchema);
module.exports = Order;
