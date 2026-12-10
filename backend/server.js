'use strict';
require('dotenv').config();

const http = require('http');
const config = require('./src/config/env');
const connectDB = require('./src/config/db');
const { getRedisClient } = require('./src/config/redis');
const createApp = require('./src/app');
const logger = require('./src/utils/logger');

/**
 * Graceful shutdown handler.
 * Closes the HTTP server, then disconnects from MongoDB and Redis.
 *
 * @param {http.Server} server
 * @param {string} signal
 */
const gracefulShutdown = (server, signal) => {
  logger.info(`${signal} received — shutting down gracefully`);

  server.close(async () => {
    logger.info('HTTP server closed');

    try {
      const mongoose = require('mongoose');
      await mongoose.connection.close();
      logger.info('MongoDB connection closed');
    } catch (err) {
      logger.error(`Error closing MongoDB: ${err.message}`);
    }

    try {
      const redis = getRedisClient();
      await redis.quit();
      logger.info('Redis connection closed');
    } catch (err) {
      logger.error(`Error closing Redis: ${err.message}`);
    }

    process.exit(0);
  });

  // Force exit if graceful shutdown takes too long
  setTimeout(() => {
    logger.error('Graceful shutdown timed out — forcing exit');
    process.exit(1);
  }, 15000);
};

/**
 * Bootstrap the application:
 * 1. Connect to MongoDB
 * 2. Initialise Redis client
 * 3. Create Express app
 * 4. Attach Socket.IO
 * 5. Start HTTP server
 */
const bootstrap = async () => {
  // 1. Database
  await connectDB();

  // 2. Redis (initialise singleton — connection is established on creation)
  getRedisClient();

  // 3. Express app
  const app = createApp();

  // 4. HTTP server
  const server = http.createServer(app);

  // 5. Socket.IO
  try {
    const { initSocketIO } = require('./src/sockets/index');
    initSocketIO(server);
    logger.info('Socket.IO server initialised');
  } catch (err) {
    logger.warn(`Socket.IO not initialised: ${err.message}`);
  }

  // 6. Listen
  server.listen(config.port, '0.0.0.0', () => {
    logger.info(
      `Server running in ${config.nodeEnv} mode on port ${config.port}`
    );
  });

  // 7. Graceful shutdown
  process.on('SIGTERM', () => gracefulShutdown(server, 'SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown(server, 'SIGINT'));

  // 8. Unhandled rejection / exception safety net
  process.on('unhandledRejection', (reason) => {
    logger.error(`Unhandled Promise Rejection: ${reason}`);
  });

  process.on('uncaughtException', (err) => {
    logger.error(`Uncaught Exception: ${err.message}\n${err.stack}`);
    gracefulShutdown(server, 'uncaughtException');
  });
};

bootstrap().catch((err) => {
  // If bootstrap itself fails (e.g. DB unreachable after retries), exit
  // eslint-disable-next-line no-console
  console.error('Fatal bootstrap error:', err);
  process.exit(1);
});
