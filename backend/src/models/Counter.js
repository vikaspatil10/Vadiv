'use strict';
const mongoose = require('mongoose');

/**
 * Counter collection for atomic daily sequence number generation.
 * Used by orderNumber and invoiceNumber generators.
 */
const counterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },  // e.g. "order-20240101" or "invoice-20240101"
    seq: { type: Number, default: 0 },
  },
  { timestamps: false, versionKey: false }
);

const Counter = mongoose.model('Counter', counterSchema);
module.exports = Counter;
