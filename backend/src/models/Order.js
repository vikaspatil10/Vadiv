'use strict';
const mongoose = require('mongoose');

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
    items: [{ type: mongoose.Schema.Types.ObjectId, ref: 'OrderItem' }],
    parentOrderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
    idempotencyKey: { type: String, sparse: true },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    cancellationReason: { type: String, trim: true },
    cancelledAt: { type: Date },
    servedAt: { type: Date },
    completedAt: { type: Date },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

orderSchema.index({ branchId: 1, tableId: 1 });
orderSchema.index({ branchId: 1, status: 1, createdAt: -1 });
orderSchema.index({ branchId: 1, createdAt: -1 });
orderSchema.index({ branchId: 1, waiterId: 1 });
orderSchema.index({ branchId: 1, orderNumber: 1 }, { unique: true });
orderSchema.index({ branchId: 1, idempotencyKey: 1 }, { unique: true, sparse: true });

const Order = mongoose.model('Order', orderSchema);
module.exports = Order;
