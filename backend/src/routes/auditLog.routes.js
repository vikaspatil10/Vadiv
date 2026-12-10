'use strict';
const express = require('express');
const { listAuditLogsHandler, getAuditLogHandler } = require('../controllers/auditLog.controller');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');

const router = express.Router();

router.get('/', authenticate, authorize('audit:read'), listAuditLogsHandler);
router.get('/:id', authenticate, authorize('audit:read'), getAuditLogHandler);

module.exports = router;
