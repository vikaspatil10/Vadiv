'use strict';
const express = require('express');
const { getActiveOrdersHandler } = require('../controllers/kds.controller');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');

const router = express.Router();

/**
 * GET /api/v1/kds/orders
 * Returns all pending/accepted/preparing orders for the kitchen display.
 * Requirements: 11.1, 11.3, 11.10
 */
router.get('/orders', authenticate, authorize('kds:read'), getActiveOrdersHandler);

module.exports = router;
