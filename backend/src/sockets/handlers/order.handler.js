'use strict';
const mongoose = require('mongoose');
const Order = require('../../models/Order');
const logger = require('../../utils/logger');

/**
 * Register waiter-side socket event handlers.
 * @param {import('socket.io').Socket} socket
 */
const registerOrderHandlers = (socket) => {
  socket.on('order:subscribe', async (payload = {}) => {
    const orderId = payload?.orderId;
    try {
      if (!socket.user.branchId || !orderId || !mongoose.Types.ObjectId.isValid(orderId)) return;
      const order = await Order.findOne({ _id: orderId, branchId: socket.user.branchId }).select('_id').lean();
      if (!order) return;
      socket.join(`order:${orderId}`);
      logger.info('Socket subscribed to order room', { userId: socket.user.id, orderId });
    } catch (err) {
      logger.warn('order:subscribe failed', { error: err.message, orderId });
    }
  });

  socket.on('order:unsubscribe', (payload = {}) => {
    const orderId = payload?.orderId;
    if (orderId && mongoose.Types.ObjectId.isValid(orderId)) {
      socket.leave(`order:${orderId}`);
    }
  });
};

module.exports = { registerOrderHandlers };
