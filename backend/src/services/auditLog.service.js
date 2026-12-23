'use strict';
const { auditQueue, isDirectWrite } = require('../jobs/auditLog.job');
const auditLogRepo = require('../repositories/auditLog.repository');
const logger = require('../utils/logger');

/**
 * Enqueue an audit log entry asynchronously (non-blocking).
 * Falls back to direct DB write if Redis/Bull is unavailable.
 */
const log = (entry) => {
  if (isDirectWrite() || !auditQueue) {
    // Direct write to MongoDB (no Redis needed)
    auditLogRepo.create(entry).catch((err) => {
      logger.error('Audit log direct write failed', { error: err.message });
    });
  } else {
    auditQueue.add(entry).catch((err) => {
      logger.warn('Audit queue add failed, falling back to direct write', { error: err.message });
      auditLogRepo.create(entry).catch((fallbackErr) => {
        logger.error('Audit log fallback direct write failed', { error: fallbackErr.message });
      });
    });
  }
};

module.exports = { log };
