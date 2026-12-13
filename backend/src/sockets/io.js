'use strict';

let _io = null;

/**
 * Store the initialized Socket.IO server instance.
 * @param {import('socket.io').Server} io
 */
const setIO = (io) => {
  _io = io;
};

/**
 * Retrieve the Socket.IO server instance.
 * @returns {import('socket.io').Server|null}
 */
const getIO = () => _io;

/**
 * Emit a real-time event strictly to clients connected to the given branch room.
 * @param {string|object} branchId
 * @param {string} event
 * @param {unknown} payload
 */
const emitToBranch = (branchId, event, payload) => {
  if (!_io || !branchId) return;
  _io.to(`branch:${branchId.toString()}`).emit(event, payload);
};

module.exports = { setIO, getIO, emitToBranch };
