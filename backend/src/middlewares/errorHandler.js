'use strict';
const mongoose = require('mongoose');
const logger = require('../utils/logger');
const { errorResponse } = require('../utils/response');
const {
  ValidationError,
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  ConflictError,
} = require('../utils/errors');

/**
 * Global Express error handler.
 * Maps known error types to appropriate HTTP status codes.
 * Never exposes stack traces or internal details to the client.
 *
 * @param {Error} err
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} _next
 */
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, _next) => {
  // Always log the full error server-side
  logger.error({
    message: err.message,
    stack: err.stack,
    method: req.method,
    url: req.originalUrl,
    ip: req.ip,
  });

  // --- Joi / custom ValidationError → 422 ---
  if (err.name === 'ValidationError' && err instanceof ValidationError) {
    return errorResponse(res, 422, err.message, err.errors || []);
  }

  // --- Mongoose validation error → 422 ---
  if (err instanceof mongoose.Error.ValidationError) {
    const errors = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message,
      code: 'INVALID_VALUE',
    }));
    return errorResponse(res, 422, 'Validation failed', errors);
  }

  // --- MongoDB duplicate key → 409 ---
  if (err.name === 'MongoServerError' && err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    return errorResponse(res, 409, `Duplicate value for ${field}`, null);
  }

  // --- Mongoose CastError (invalid ObjectId, etc.) → 422 ---
  if (err instanceof mongoose.Error.CastError) {
    return errorResponse(res, 422, `Invalid value for field '${err.path}'`, null);
  }

  // --- JWT errors → 401 ---
  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    return errorResponse(res, 401, 'Invalid or expired token', null);
  }

  // --- Custom operational errors ---
  if (err instanceof AuthenticationError) {
    return errorResponse(res, 401, err.message, null);
  }

  if (err instanceof AuthorizationError) {
    return errorResponse(res, 403, err.message, null);
  }

  if (err instanceof NotFoundError) {
    return errorResponse(res, 404, err.message, null);
  }

  if (err instanceof ConflictError) {
    return errorResponse(res, 409, err.message, null);
  }

  // express-rate-limit sets status 429 directly; also handle a custom RateLimitError
  if (err.statusCode === 429 || err.name === 'RateLimitError') {
    return errorResponse(res, 429, 'Too many requests. Please try again later.', null);
  }

  // --- Any other operational AppError with a known statusCode ---
  if (err.isOperational && err.statusCode) {
    return errorResponse(res, err.statusCode, err.message, null);
  }

  // --- Unhandled / unexpected errors → 500 ---
  return errorResponse(res, 500, 'An unexpected error occurred. Please try again later.', null);
};

module.exports = errorHandler;
