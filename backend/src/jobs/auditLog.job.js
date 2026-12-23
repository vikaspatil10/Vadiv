'use strict';
const logger = require('../utils/logger');

let auditQueue = null;
let directWrite = false;

try {
  const Bull = require('bull');
  const config = require('../config/env');
  const auditLogRepo = require('../repositories/auditLog.repository');

  auditQueue = new Bull('audit-log', {
    redis: config.redis.url,
    settings: { maxStalledCount: 1 },
  });

  auditQueue.process(async (job) => {
    await auditLogRepo.create(job.data);
  });

  auditQueue.on('error', (err) => {
    logger.warn(`Audit queue error: ${err.message} — switching to direct write`);
    directWrite = true;
  });

  auditQueue.on('failed', (job, err) => {
    logger.error('Audit log job failed', { jobId: job.id, error: err.message });
  });

  // Test connection and recover automatically when Redis reconnects
  auditQueue.client.on('error', () => { directWrite = true; });
  auditQueue.client.on('ready', () => { directWrite = false; });

  logger.info('Audit log queue initialized');
} catch (err) {
  logger.warn(`Audit log queue unavailable: ${err.message} — using direct write`);
  directWrite = true;
  auditQueue = null;
}

module.exports = { auditQueue, isDirectWrite: () => directWrite };
