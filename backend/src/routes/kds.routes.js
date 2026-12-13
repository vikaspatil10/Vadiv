'use strict';
const express = require('express');
const { getActiveOrdersHandler } = require('../controllers/kds.controller');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const requireBranch = require('../middlewares/requireBranch');

const router = express.Router();

router.get('/orders', authenticate, requireBranch, authorize('kds:read'), getActiveOrdersHandler);

module.exports = router;
