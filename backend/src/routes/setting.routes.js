'use strict';
const express = require('express');
const { getAllSettings, updateSetting } = require('../controllers/setting.controller');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');

const router = express.Router();

router.get('/', authenticate, authorize('settings:read'), getAllSettings);
router.put('/:key', authenticate, authorize('settings:update'), updateSetting);

module.exports = router;
