'use strict';
const mongoose = require('mongoose');
const { Server } = require('socket.io');
const { createAdapter } = require('@socket.io/redis-adapter');
const Branch = require('../models/Branch');
const { socketAuthMiddleware } = require('./auth.socket');
const { registerOrderHandlers } = require('./handlers/order.handler');
const { registerKdsHandlers } = require('./handlers/kds.handler');
const { setIO } = require('./io');
const { getRedisClient } = require('../config/redis');
const config = require('../config/env');
const logger = require('../utils/logger');

/**
 * Role → Socket.IO room mapping. Requirements: 18.1, 18.2
 */
const ROLE_ROOMS = {
  super_admin: 'admin',
  admin: 'admin',
  waiter: 'waiter',
  chef: 'kitchen',
  counter_staff: 'counter',
};

const joinBranchRooms = (socket, branchId, role) => {
  if (!branchId) return;
  const bId = String(branchId);
  socket.join(`branch:${bId}`);
  const roleRoom = ROLE_ROOMS[role];
  if (roleRoom) socket.join(`branch:${bId}:${roleRoom}`);
};

const leaveBranchRooms = (socket, branchId, role) => {
  if (!branchId) return;
  const bId = String(branchId);
  socket.leave(`branch:${bId}`);
  const roleRoom = ROLE_ROOMS[role];
  if (roleRoom) socket.leave(`branch:${bId}:${roleRoom}`);
};

/**
 * Initialise the Socket.IO server, attach Redis adapter, apply auth middleware,
 * and register event handlers. Requirements: 18.1–18.6
 *
 * @param {import('http').Server} httpServer
 * @returns {import('socket.io').Server}
 */
const initSocketIO = (httpServer) => {
  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (config.cors.isOriginAllowed(origin)) return callback(null, true);
        callback(new Error(`Socket CORS: origin '${origin}' not allowed`));
      },
      methods: ['GET', 'POST'],
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  // Attach the Redis adapter after the async client connection is ready.
  try {
    const pubClient = getRedisClient();
    let adapterAttached = false;
    const attachRedisAdapter = async () => {
      if (adapterAttached || pubClient.status !== 'ready') return;
      adapterAttached = true;
      const subClient = pubClient.duplicate();
      subClient.on('error', (err) => logger.warn('Socket.IO Redis subscriber error', { error: err.message }));
      if (subClient.status !== 'ready') {
        await new Promise((resolve, reject) => {
          subClient.once('ready', resolve);
          subClient.once('error', reject);
          if (subClient.status === 'wait') subClient.connect().catch(reject);
        });
      }
      io.adapter(createAdapter(pubClient, subClient));
      logger.info('Socket.IO Redis adapter attached');
    };

    if (pubClient.status === 'ready') attachRedisAdapter().catch((err) => {
      adapterAttached = false;
      logger.warn('Socket.IO Redis adapter skipped', { error: err.message });
    });
    else pubClient.once('ready', () => attachRedisAdapter().catch((err) => {
      adapterAttached = false;
      logger.warn('Socket.IO Redis adapter skipped', { error: err.message });
    }));
  } catch (err) {
    logger.warn('Socket.IO Redis adapter skipped', { error: err.message });
  }

  // JWT auth middleware (Req 18.2, 18.3)
  io.use(socketAuthMiddleware);

  io.on('connection', (socket) => {
    const { id: userId, role, branchId } = socket.user;

    joinBranchRooms(socket, branchId, role);
    socket.join(`user:${userId}`);

    logger.info('Socket connected', { userId, role, branchId, socketId: socket.id });

    if (role === 'super_admin') {
      socket.on('branch:switch', async (payload = {}) => {
        try {
          const nextBranchId = payload?.branchId ? String(payload.branchId).trim() : null;
          if (nextBranchId) {
            if (!mongoose.Types.ObjectId.isValid(nextBranchId)) return;
            const branch = await Branch.findOne({ _id: nextBranchId, isDeleted: false }).select('_id').lean();
            if (!branch) return;
          }
          leaveBranchRooms(socket, socket.user.branchId, role);
          for (const room of socket.rooms) {
            if (room.startsWith('order:')) socket.leave(room);
          }
          socket.user.branchId = nextBranchId || null;
          joinBranchRooms(socket, socket.user.branchId, role);
        } catch (err) {
          logger.warn('branch:switch failed', { error: err.message });
        }
      });
    }

    // Register feature handlers
    registerOrderHandlers(socket);
    registerKdsHandlers(socket);

    socket.on('disconnect', (reason) => {
      logger.info('Socket disconnected', { userId, socketId: socket.id, reason });
    });
  });

  // Store io instance for use by services
  setIO(io);

  return io;
};

module.exports = { initSocketIO };
