'use strict';
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const config = require('../config/env');

/**
 * Socket.IO JWT handshake middleware.
 * Verifies the access token and resolves the socket's active branchId.
 */
const socketAuthMiddleware = async (socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) {
    return next(new Error('Authentication error: token required'));
  }

  try {
    const decoded = jwt.verify(token, config.jwt.accessSecret);
    let activeBranchId = decoded.branchId || null;

    if (decoded.role === 'super_admin') {
      const requested = socket.handshake.auth?.branchId;
      activeBranchId = requested && mongoose.Types.ObjectId.isValid(requested) ? String(requested) : null;
    }

    socket.user = {
      id: decoded.id,
      role: decoded.role,
      permissions: decoded.permissions,
      branchId: activeBranchId,
    };
    next();
  } catch {
    next(new Error('Authentication error: invalid or expired token'));
  }
};

module.exports = { socketAuthMiddleware };
