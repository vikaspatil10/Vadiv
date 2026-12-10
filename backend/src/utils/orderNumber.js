'use strict';
const Counter = require('../models/Counter');

/**
 * Generate a unique order number in the format ORD-YYYYMMDD-NNN.
 * Uses an atomic MongoDB counter to ensure uniqueness.
 * @returns {Promise<string>}
 */
const generateOrderNumber = async () => {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, ''); // YYYYMMDD
  const counterId = `order-${dateStr}`;

  const counter = await Counter.findByIdAndUpdate(
    counterId,
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );

  const seq = String(counter.seq).padStart(3, '0');
  return `ORD-${dateStr}-${seq}`;
};

module.exports = { generateOrderNumber };
