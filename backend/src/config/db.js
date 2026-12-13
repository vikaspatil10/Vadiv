'use strict';
const mongoose = require('mongoose');
const config = require('./env');
const logger = require('../utils/logger');

const MAX_RETRIES = 5;
const RETRY_DELAY_MS = 5000;

/**
 * Connect to MongoDB with automatic retry on failure.
 * Registers connection lifecycle event handlers for logging.
 */
const connectDB = async () => {
  mongoose.connection.on('connected', () => {
    logger.info('MongoDB connection established');
  });

  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB connection lost');
  });

  mongoose.connection.on('reconnected', () => {
    logger.info('MongoDB reconnected');
  });

  mongoose.connection.on('error', (err) => {
    logger.error(`MongoDB connection error: ${err.message}`);
  });

  let attempt = 0;

  while (attempt < MAX_RETRIES) {
    try {
      await mongoose.connect(config.db.uri, {
        maxPoolSize: 20,
        minPoolSize: 2,
        serverSelectionTimeoutMS: 10000,
        socketTimeoutMS: 45000,
      });
      logger.info(`MongoDB is running: connected to ${mongoose.connection.host}/${mongoose.connection.name}`);
      return; // connected successfully
    } catch (err) {
      attempt += 1;
      logger.error(
        `MongoDB connection attempt ${attempt}/${MAX_RETRIES} failed: ${err.message}`
      );

      if (attempt >= MAX_RETRIES) {
        logger.error('Max MongoDB connection retries reached. Exiting.');
        process.exit(1);
      }

      logger.info(`Retrying MongoDB connection in ${RETRY_DELAY_MS / 1000}s…`);
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    }
  }
};

module.exports = connectDB;
