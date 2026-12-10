'use strict';
const { AuthorizationError } = require('../utils/errors');

/**
 * Authorization middleware factory.
 * Returns a middleware that rejects the request with 403 if the authenticated
 * user's permissions array does not include the required permission string.
 *
 * Usage:
 *   router.get('/admin-only', authenticate, authorize('users:read'), handler)
 *
 * @param {string} requiredPermission - e.g. 'orders:create'
 * @returns {import('express').RequestHandler}
 */
const authorize = (requiredPermission) => (req, _res, next) => {
  if (!req.user) {
    return next(new AuthorizationError('Not authenticated'));
  }

  const { permissions } = req.user;

  if (!Array.isArray(permissions) || !permissions.includes(requiredPermission)) {
    return next(
      new AuthorizationError(
        `You do not have permission to perform this action (requires: ${requiredPermission})`
      )
    );
  }

  next();
};

module.exports = authorize;
