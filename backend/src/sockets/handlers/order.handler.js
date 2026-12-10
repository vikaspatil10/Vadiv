'use strict';
const logger = require('../../utils/logger');

/**
 * Register waiter-side socket event handlers.
 * @param {import('socket.io').Socket} socket
 */
const registerOrderHandlers = (socket) => {
  socket.on('order:subscribe', ({ orderId }) => {
    socket.join(`order:${orderId}`);
    logger.info('Socket subscribed to order room', { userId: socket.user.id, orderId });
  });

  socket.on('order:unsubscribe', ({ orderId }) => {
    socket.leave(`order:${orderId}`);
  });
};

module.exports = { registerOrderHandlers };
