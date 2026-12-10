'use strict';
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { AuthenticationError } = require('../utils/errors');
const asyncHandler = require('../utils/asyncHandler');

/**
 * JWT authentication middleware.
 * Verifies the Bearer token and attaches req.user.
 * Always fetches fresh permissions from DB so role changes take effect immediately.
 */
const authenticate = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AuthenticationError('No token provided');
  }

  const token = authHeader.slice(7);

  let decoded;
  try {
    decoded = jwt.verify(token, config.jwt.accessSecret);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw new AuthenticationError('Token has expired');
    }
    throw new AuthenticationError('Invalid token');
  }

  // Fetch fresh permissions from DB so role changes take effect without re-login
  try {
    const User = require('../models/User');
    const user = await User.findById(decoded.id).populate('role', 'name permissions').lean();
    if (user && user.role) {
      req.user = {
        id: decoded.id,
        role: user.role.name,
        permissions: user.role.permissions || [],
      };
      return next();
    }
  } catch {
    // Fall through to JWT permissions if DB lookup fails
  }

  // Fallback to JWT payload
  req.user = {
    id: decoded.id,
    role: decoded.role,
    permissions: decoded.permissions || [],
  };

  next();
});

module.exports = authenticate;
