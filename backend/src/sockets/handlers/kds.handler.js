'use strict';
const orderService = require('../../services/order.service');
const logger = require('../../utils/logger');

/**
 * Register KDS socket event handlers for a connected chef client.
 * Requirements: 11.8
 *
 * @param {import('socket.io').Socket} socket
 */
const registerKdsHandlers = (socket) => {
  /**
   * Chef updates an order status directly from the KDS card.
   * Event: kds:status_update
   * Payload: { orderId, status }
   */
  socket.on('kds:status_update', async ({ orderId, status }) => {
    try {
      await orderService.updateOrderStatus(orderId, { status }, socket.user.id);
    } catch (err) {
      logger.error('kds:status_update error', { error: err.message, orderId, status });
      socket.emit('kds:error', { message: err.message });
    }
  });
};

module.exports = { registerKdsHandlers };
