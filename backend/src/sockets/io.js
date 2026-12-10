'use strict';

/**
 * Shared Socket.IO instance holder.
 *
 * Services that need to emit events import { getIO } from this module.
 * The Socket.IO server (Task 15) calls setIO(io) once during startup.
 * Until then, getIO() returns null and callers should guard accordingly.
 */

let _io = null;

/**
 * Store the initialized Socket.IO server instance.
 * Called once from the Socket.IO initialisation module (sockets/index.js).
 * @param {import('socket.io').Server} io
 */
const setIO = (io) => {
  _io = io;
};

/**
 * Retrieve the Socket.IO server instance.
 * Returns null if the server has not been initialized yet.
 * @returns {import('socket.io').Server|null}
 */
const getIO = () => _io;

module.exports = { setIO, getIO };
