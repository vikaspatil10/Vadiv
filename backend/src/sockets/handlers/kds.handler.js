'use strict';
const logger = require('../../utils/logger');

/**
 * Register KDS socket event handlers.
 * Kitchen Display is read-only for chefs (KOTs are printed manually for the kitchen).
 * @param {import('socket.io').Socket} socket
 */
const registerKdsHandlers = (socket) => {
  socket.on('kds:status_update', () => {
    logger.info('Ignored kds:status_update — KDS is read-only under KOT workflow', {
      userId: socket.user?.id,
      role: socket.user?.role,
    });
    socket.emit('kds:error', {
      message: 'Kitchen status updates are disabled. Please use printed KOTs.',
    });
  });
};

module.exports = { registerKdsHandlers };
