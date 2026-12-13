'use strict';
const express = require('express');
const { listAuditLogsHandler, getAuditLogHandler } = require('../controllers/auditLog.controller');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const requireBranch = require('../middlewares/requireBranch');

const router = express.Router();

router.use(authenticate, requireBranch);

router.get('/', authorize('audit:read'), listAuditLogsHandler);
router.get('/:id', authorize('audit:read'), getAuditLogHandler);

module.exports = router;
