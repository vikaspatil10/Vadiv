'use strict';
const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema(
  {
    billId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Bill',
      required: [true, 'Bill ID is required'],
    },
    method: {
      type: String,
      enum: ['cash', 'card', 'upi'],
      required: [true, 'Payment method is required'],
    },
    amount: {
      type: Number,
      required: [true, 'Amount is required'],
      min: [0, 'Amount cannot be negative'],
    },
    reference: { type: String, trim: true },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Recorded by is required'],
    },
  },
  { timestamps: true, updatedAt: false }
);

transactionSchema.index({ billId: 1 });

const Transaction = mongoose.model('Transaction', transactionSchema);
module.exports = Transaction;
