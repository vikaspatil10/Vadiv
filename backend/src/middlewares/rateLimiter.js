'use strict';
const rateLimit = require('express-rate-limit');
const { errorResponse } = require('../utils/response');

/**
 * Shared rate-limit response handler — returns the standard JSON envelope
 * instead of the default plain-text response from express-rate-limit.
 */
const rateLimitHandler = (_req, res) => {
  return errorResponse(res, 429, 'Too many requests. Please try again later.', null);
};

/**
 * Global rate limiter: 100 requests per minute per IP.
 * Applied to all API routes.
 */
const globalLimiter = rateLimit({
  windowMs: 60 * 1000,       // 1 minute
  max: 100,
  standardHeaders: true,     // Return rate limit info in `RateLimit-*` headers
  legacyHeaders: false,
  handler: rateLimitHandler,
});

/**
 * Auth-specific rate limiter: 20 requests per 15 minutes per IP (dev-friendly).
 * Applied only to authentication endpoints (login, refresh).
 */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,  // 15 minutes
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler,
  skip: (req) => process.env.NODE_ENV === 'development', // skip in dev
});

const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler,
});

module.exports = { globalLimiter, authLimiter, passwordResetLimiter };
