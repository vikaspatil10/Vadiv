'use strict';
const Counter = require('../models/Counter');

/**
 * Generate a unique order number in the format ORD-<CODE>-YYYYMMDD-NNN (or ORD-YYYYMMDD-NNN).
 * Uses an atomic MongoDB counter scoped per branch to ensure uniqueness.
 * @param {string} [branchId]
 * @param {string} [branchCode]
 * @returns {Promise<string>}
 */
const generateOrderNumber = async (branchId = 'default', branchCode = '') => {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
  const counterId = `order-${branchId}-${dateStr}`;

  const counter = await Counter.findByIdAndUpdate(
    counterId,
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );

  const seq = String(counter.seq).padStart(3, '0');
  const prefix = branchCode ? `ORD-${String(branchCode).toUpperCase()}` : 'ORD';
  return `${prefix}-${dateStr}-${seq}`;
};

module.exports = { generateOrderNumber };
