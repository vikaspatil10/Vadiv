'use strict';
/**
 * Wraps an async Express route handler to forward errors to the global error handler.
 * Eliminates try/catch boilerplate in controllers.
 * @param {Function} fn - async (req, res, next) => {}
 */
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

module.exports = asyncHandler;
