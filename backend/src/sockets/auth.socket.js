'use strict';
const jwt = require('jsonwebtoken');
const config = require('../config/env');

/**
 * Socket.IO JWT handshake middleware.
 * Verifies the access token from socket.handshake.auth.token,
 * attaches socket.user on success, rejects with connect_error on failure.
 * Requirements: 18.2, 18.3
 */
const socketAuthMiddleware = (socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) {
    return next(new Error('Authentication error: token required'));
  }

  try {
    const decoded = jwt.verify(token, config.jwt.accessSecret);
    socket.user = { id: decoded.id, role: decoded.role, permissions: decoded.permissions };
    next();
  } catch {
    next(new Error('Authentication error: invalid or expired token'));
  }
};

module.exports = { socketAuthMiddleware };
