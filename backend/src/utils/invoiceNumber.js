'use strict';
const Counter = require('../models/Counter');

/**
 * Generate a unique invoice number in the format INV-<CODE>-YYYYMMDD-NNNN (or INV-YYYYMMDD-NNNN).
 * Uses an atomic MongoDB counter scoped per branch to ensure uniqueness.
 * @param {string} [branchId]
 * @param {string} [branchCode]
 * @returns {Promise<string>}
 */
const generateInvoiceNumber = async (branchId = 'default', branchCode = '') => {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
  const counterId = `invoice-${branchId}-${dateStr}`;

  const counter = await Counter.findByIdAndUpdate(
    counterId,
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );

  const seq = String(counter.seq).padStart(4, '0');
  const prefix = branchCode ? `INV-${String(branchCode).toUpperCase()}` : 'INV';
  return `${prefix}-${dateStr}-${seq}`;
};

module.exports = { generateInvoiceNumber };
