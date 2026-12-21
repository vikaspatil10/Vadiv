'use strict';
const Counter = require('../models/Counter');

/**
 * Generate a unique incremental invoice number in the format INV-<CODE>-NNNN (or INV-NNNN).
 * Uses an atomic MongoDB counter scoped per branch to ensure uniqueness without a date segment.
 * @param {string} [branchId]
 * @param {string} [branchCode]
 * @returns {Promise<string>}
 */
const generateInvoiceNumber = async (branchId = 'default', branchCode = '') => {
  const counterId = `invoice-${branchId}`;

  const counter = await Counter.findByIdAndUpdate(
    counterId,
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );

  const seq = String(counter.seq).padStart(4, '0');
  const prefix = branchCode ? `INV-${String(branchCode).toUpperCase()}` : 'INV';
  return `${prefix}-${seq}`;
};

module.exports = { generateInvoiceNumber };
