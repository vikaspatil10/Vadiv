'use strict';
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const config = require('../config/env');
const { AuthenticationError, AuthorizationError, ValidationError } = require('../utils/errors');
const asyncHandler = require('../utils/asyncHandler');

const AUTH_CACHE_TTL_MS = 20000;
const userAuthCache = new Map();
const branchCache = new Map();

const getCached = (map, key) => {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return null;
  }
  return entry.value;
};

const setCached = (map, key, value) => {
  if (map.size > 500) map.clear();
  map.set(key, { value, expiresAt: Date.now() + AUTH_CACHE_TTL_MS });
};

const invalidateAuthUser = (userId) => {
  if (userId) userAuthCache.delete(String(userId));
};

const invalidateAuthBranch = (branchId) => {
  if (branchId) branchCache.delete(String(branchId));
  userAuthCache.clear();
};

/**
 * JWT authentication middleware.
 * Verifies the Bearer token, loads user/role/branch state (with short TTL cache),
 * and resolves the effective branch context onto req.branchId.
 */
const authenticate = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AuthenticationError('No token provided');
  }

  const token = authHeader.slice(7);

  let decoded;
  try {
    decoded = jwt.verify(token, config.jwt.accessSecret, { algorithms: ['HS256'] });
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw new AuthenticationError('Token has expired');
    }
    throw new AuthenticationError('Invalid token');
  }

  const User = require('../models/User');
  const Branch = require('../models/Branch');

  let user = getCached(userAuthCache, String(decoded.id));
  if (!user) {
    user = await User.findOne({ _id: decoded.id, isDeleted: false })
      .populate('role', 'name permissions')
      .populate('branchId', 'name code isActive isDeleted')
      .lean();
    if (user && user.role) {
      setCached(userAuthCache, String(decoded.id), user);
    }
  }

  if (!user || !user.role) {
    throw new AuthenticationError('Invalid token');
  }

  if (!user.isActive) {
    throw new AuthorizationError('Account is inactive');
  }

  if ((decoded.tv ?? 0) !== (user.tokenVersion ?? 0)) {
    throw new AuthenticationError('Token has been revoked');
  }

  const roleName = user.role.name;
  const permissions = user.role.permissions || [];

  let userBranchId = null;
  let effectiveBranchId = null;
  let effectiveBranchCode = '';

  if (roleName === 'super_admin') {
    const requestedBranchId = (req.headers['x-branch-id'] || req.query.branchId || '').toString().trim();
    if (requestedBranchId) {
      if (!mongoose.Types.ObjectId.isValid(requestedBranchId)) {
        throw new ValidationError('Invalid branch ID', [
          { field: 'branchId', message: 'Branch ID must be a valid ObjectId', code: 'INVALID_BRANCH' },
        ]);
      }
      let branch = getCached(branchCache, requestedBranchId);
      if (!branch) {
        branch = await Branch.findOne({ _id: requestedBranchId, isDeleted: false }).lean();
        if (branch) setCached(branchCache, requestedBranchId, branch);
      }
      if (!branch) {
        throw new ValidationError('Selected branch not found', [
          { field: 'branchId', message: 'Selected branch not found', code: 'BRANCH_NOT_FOUND' },
        ]);
      }
      effectiveBranchId = branch._id.toString();
      effectiveBranchCode = branch.code || '';
    }
  } else {
    if (!user.branchId || user.branchId.isDeleted) {
      throw new AuthorizationError('User is not assigned to an active branch');
    }
    if (!user.branchId.isActive) {
      throw new AuthorizationError('Assigned branch is inactive');
    }
    userBranchId = user.branchId._id.toString();
    effectiveBranchId = userBranchId;
    effectiveBranchCode = user.branchId.code || '';
  }

  req.user = {
    id: decoded.id,
    role: roleName,
    permissions,
    branchId: userBranchId,
  };
  req.branchId = effectiveBranchId;
  req.branchCode = effectiveBranchCode;

  next();
});

authenticate.invalidateAuthUser = invalidateAuthUser;
authenticate.invalidateAuthBranch = invalidateAuthBranch;

module.exports = authenticate;
