'use strict';
const mongoose = require('mongoose');

const billItemSchema = new mongoose.Schema(
  {
    menuItemId: { type: mongoose.Schema.Types.ObjectId, ref: 'MenuItem' },
    name: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    gstRate: { type: Number, required: true, min: 0 },
    lineTotal: { type: Number, required: true, min: 0 },
    gstAmount: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const gstBreakdownSchema = new mongoose.Schema(
  {
    rate: { type: Number, required: true },
    taxableAmount: { type: Number, required: true },
    gstAmount: { type: Number, required: true },
  },
  { _id: false }
);

const billSchema = new mongoose.Schema(
  {
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      required: [true, 'Branch ID is required'],
    },
    invoiceNumber: {
      type: String,
      required: [true, 'Invoice number is required'],
      trim: true,
    },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: [true, 'Order ID is required'],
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
    items: [billItemSchema],
    subtotal: { type: Number, required: true, min: 0 },
    gstBreakdown: [gstBreakdownSchema],
    totalGst: { type: Number, required: true, min: 0 },
    discountType: {
      type: String,
      enum: ['percentage', 'fixed', 'none'],
      default: 'none',
    },
    discountValue: { type: Number, default: 0, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    parcelCharges: { type: Number, default: 0, min: 0 },
    grandTotal: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ['draft', 'unpaid', 'paid', 'cancelled', 'refunded'],
      default: 'unpaid',
    },
    transactions: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Transaction' }],
    cancellationReason: { type: String, trim: true },
    refundAmount: { type: Number, min: 0 },
    refundReason: { type: String, trim: true },
    refundedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    refundedAt: { type: Date },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false }
);

billSchema.index({ branchId: 1, invoiceNumber: 1 }, { unique: true });
billSchema.index({ orderId: 1 }, { unique: true });
billSchema.index({ branchId: 1, status: 1, createdAt: -1 });
billSchema.index({ branchId: 1, createdAt: -1 });

const Bill = mongoose.model('Bill', billSchema);
module.exports = Bill;
