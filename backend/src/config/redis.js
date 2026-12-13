'use strict';
const Redis = require('ioredis');
const config = require('./env');
const logger = require('../utils/logger');

let client = null;
let redisAvailable = false;

/**
 * Returns the ioredis singleton, creating it on first call.
 * If Redis is unavailable, returns a no-op stub so the app still starts.
 * @returns {Redis|object}
 */
const getRedisClient = () => {
  if (client) return client;

  if (config.isProduction && config.redis.url === 'redis://localhost:6379') {
    client = createNoOpClient();
    return client;
  }

  try {
    client = new Redis(config.redis.url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableReadyCheck: false,
      retryStrategy(times) {
        if (times > 3) {
          logger.warn('Redis: not available, running without cache/queue');
          return null; // stop retrying
        }
        return Math.min(times * 500, 2000);
      },
    });

    client.on('connect', () => { redisAvailable = true; logger.info('Redis connection established'); });
    client.on('ready', () => { redisAvailable = true; logger.info('Redis client ready'); });
    client.on('error', (err) => logger.warn(`Redis unavailable: ${err.message}`));
    client.on('close', () => { redisAvailable = false; });

    // Attempt connection but don't block startup
    client.connect().catch(() => {
      logger.warn('Redis not available — caching and real-time scaling disabled');
    });
  } catch (err) {
    logger.warn(`Redis init failed: ${err.message} — running without Redis`);
    // Return a no-op stub
    client = createNoOpClient();
  }

  return client;
};

/**
 * Create a no-op Redis stub so callers don't crash when Redis is unavailable.
 */
const createNoOpClient = () => ({
  get: async () => null,
  set: async () => null,
  setex: async () => null,
  del: async () => null,
  quit: async () => null,
  duplicate: () => createNoOpClient(),
  on: () => {},
  connect: async () => {},
});

const isRedisAvailable = () => redisAvailable;

module.exports = { getRedisClient, isRedisAvailable };
