'use strict';
const express = require('express');
const router = express.Router();

// ── Auth ──────────────────────────────────────────────────────────────────────
router.use('/auth', require('./auth.routes'));

// ── Branches ──────────────────────────────────────────────────────────────────
router.use('/branches', require('./branch.routes'));

// ── Users ─────────────────────────────────────────────────────────────────────
// Mounted at /api/v1/users (see app.js which mounts this router at /api/v1)
router.use('/users', require('./user.routes'));

// ── Tables ────────────────────────────────────────────────────────────────────
// Mounted at /api/v1/tables
router.use('/tables', require('./table.routes'));

// ── Menu Categories ───────────────────────────────────────────────────────────
router.use('/menu/categories', require('./menuCategory.routes'));

// ── Menu Items ────────────────────────────────────────────────────────────────
router.use('/menu/items', require('./menuItem.routes'));

// ── Orders ────────────────────────────────────────────────────────────────────
router.use('/orders', require('./order.routes'));

// ── Order Change Requests (Waiter → Admin approval queue) ─────────────────────
router.use('/order-change-requests', require('./orderChangeRequest.routes'));

// ── KDS ───────────────────────────────────────────────────────────────────────
router.use('/kds', require('./kds.routes'));

// ── Billing ───────────────────────────────────────────────────────────────────
router.use('/billing', require('./billing.routes'));

// ── Dashboard ─────────────────────────────────────────────────────────────────
router.use('/dashboard', require('./dashboard.routes'));

// ── Reports ───────────────────────────────────────────────────────────────────
router.use('/reports', require('./report.routes'));

// ── Audit Logs ────────────────────────────────────────────────────────────────
router.use('/audit-logs', require('./auditLog.routes'));

// ── Settings ──────────────────────────────────────────────────────────────────
router.use('/settings', require('./setting.routes'));

// Additional feature routes will be mounted here as modules are implemented.

module.exports = router;
