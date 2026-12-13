'use strict';
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const config = require('../config/env');
const { AuthenticationError, AuthorizationError, ValidationError } = require('../utils/errors');
const asyncHandler = require('../utils/asyncHandler');

/**
 * JWT authentication middleware.
 * Verifies the Bearer token, loads fresh user/role/branch state from DB,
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
    decoded = jwt.verify(token, config.jwt.accessSecret);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw new AuthenticationError('Token has expired');
    }
    throw new AuthenticationError('Invalid token');
  }

  const User = require('../models/User');
  const Branch = require('../models/Branch');

  const user = await User.findOne({ _id: decoded.id, isDeleted: false })
    .populate('role', 'name permissions')
    .populate('branchId', 'name code isActive isDeleted')
    .lean();

  if (!user || !user.role) {
    throw new AuthenticationError('Invalid token');
  }

  if (!user.isActive) {
    throw new AuthorizationError('Account is inactive');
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
      const branch = await Branch.findOne({ _id: requestedBranchId, isDeleted: false }).lean();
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

module.exports = authenticate;
