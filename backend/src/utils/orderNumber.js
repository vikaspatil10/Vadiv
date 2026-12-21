'use strict';
const Counter = require('../models/Counter');

/**
 * Generate a unique incremental order number in the format ORD-<CODE>-NNNN (or ORD-NNNN).
 * Uses an atomic MongoDB counter scoped per branch to ensure uniqueness without a date segment.
 * @param {string} [branchId]
 * @param {string} [branchCode]
 * @returns {Promise<string>}
 */
const generateOrderNumber = async (branchId = 'default', branchCode = '') => {
  const counterId = `order-${branchId}`;

  const counter = await Counter.findByIdAndUpdate(
    counterId,
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );

  const seq = String(counter.seq).padStart(4, '0');
  const prefix = branchCode ? `ORD-${String(branchCode).toUpperCase()}` : 'ORD';
  return `${prefix}-${seq}`;
};

module.exports = { generateOrderNumber };
