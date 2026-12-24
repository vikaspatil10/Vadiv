'use strict';
const mongoose = require('mongoose');

const orderChangeRequestSchema = new mongoose.Schema(
  {
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      required: true,
    },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
    },
    orderNumber: { type: String, required: true, trim: true },
    orderType: { type: String, enum: ['dine_in', 'parcel'], default: 'dine_in' },
    tableNumber: { type: String, trim: true, default: '' },
    requestType: {
      type: String,
      enum: ['update_quantity', 'remove_item', 'cancel_order'],
      required: true,
    },
    itemId: { type: mongoose.Schema.Types.ObjectId, default: null },
    itemName: { type: String, trim: true, default: '' },
    currentQuantity: { type: Number, default: null },
    requestedQuantity: { type: Number, default: null },
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    requestedByName: { type: String, trim: true, default: '' },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, trim: true, maxlength: 300, default: '' },
  },
  { timestamps: true, versionKey: false }
);

orderChangeRequestSchema.index({ branchId: 1, status: 1, createdAt: -1 });
orderChangeRequestSchema.index({ branchId: 1, orderId: 1, status: 1 });

const OrderChangeRequest = mongoose.model('OrderChangeRequest', orderChangeRequestSchema);
module.exports = OrderChangeRequest;
