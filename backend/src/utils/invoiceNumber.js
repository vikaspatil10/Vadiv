'use strict';
const Counter = require('../models/Counter');

/**
 * Generate a unique invoice number in the format INV-YYYYMMDD-NNNN.
 * Uses an atomic MongoDB counter to ensure uniqueness.
 * @returns {Promise<string>}
 */
const generateInvoiceNumber = async () => {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
  const counterId = `invoice-${dateStr}`;

  const counter = await Counter.findByIdAndUpdate(
    counterId,
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );

  const seq = String(counter.seq).padStart(4, '0');
  return `INV-${dateStr}-${seq}`;
};

module.exports = { generateInvoiceNumber };
