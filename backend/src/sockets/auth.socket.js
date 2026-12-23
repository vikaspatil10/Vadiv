'use strict';
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const config = require('../config/env');
const User = require('../models/User');
const Branch = require('../models/Branch');

const SOCKET_AUTH_CACHE_TTL_MS = 20000;
const socketUserCache = new Map();
const socketBranchCache = new Map();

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
  map.set(key, { value, expiresAt: Date.now() + SOCKET_AUTH_CACHE_TTL_MS });
};

const invalidateSocketUser = (userId) => {
  if (userId) socketUserCache.delete(String(userId));
};

const invalidateSocketBranch = (branchId) => {
  if (branchId) socketBranchCache.delete(String(branchId));
  socketUserCache.clear();
};

/**
 * Socket.IO JWT handshake middleware.
 * Verifies the access token and checks live user/role/branch status.
 */
const socketAuthMiddleware = async (socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) {
    return next(new Error('Authentication error: token required'));
  }

  try {
    const decoded = jwt.verify(token, config.jwt.accessSecret, { algorithms: ['HS256'] });
    const userId = String(decoded.id);

    let user = getCached(socketUserCache, userId);
    if (!user) {
      user = await User.findOne({ _id: userId, isDeleted: false })
        .populate('role', 'name permissions')
        .populate('branchId', 'isActive isDeleted')
        .lean();
      if (user && user.role) {
        setCached(socketUserCache, userId, user);
      }
    }

    if (!user || !user.role || !user.isActive) {
      return next(new Error('Authentication error: account inactive or not found'));
    }

    if ((decoded.tv ?? 0) !== (user.tokenVersion ?? 0)) {
      return next(new Error('Authentication error: token revoked'));
    }

    const roleName = user.role.name;
    let activeBranchId = null;

    if (roleName === 'super_admin') {
      const requested = socket.handshake.auth?.branchId;
      if (requested && mongoose.Types.ObjectId.isValid(requested)) {
        const reqId = String(requested);
        let branch = getCached(socketBranchCache, reqId);
        if (!branch) {
          branch = await Branch.findOne({ _id: reqId, isDeleted: false }).lean();
          if (branch) setCached(socketBranchCache, reqId, branch);
        }
        activeBranchId = branch ? branch._id.toString() : null;
      }
    } else {
      if (!user.branchId || user.branchId.isDeleted || !user.branchId.isActive) {
        return next(new Error('Authentication error: assigned branch is inactive'));
      }
      activeBranchId = user.branchId._id.toString();
    }

    socket.user = {
      id: userId,
      role: roleName,
      permissions: user.role.permissions || [],
      branchId: activeBranchId,
    };
    next();
  } catch {
    next(new Error('Authentication error: invalid or expired token'));
  }
};

module.exports = { socketAuthMiddleware, invalidateSocketUser, invalidateSocketBranch };
