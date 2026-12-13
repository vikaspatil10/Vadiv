'use strict';
const express = require('express');
const { getAllSettings, updateSetting } = require('../controllers/setting.controller');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const requireBranch = require('../middlewares/requireBranch');

const router = express.Router();

router.use(authenticate, requireBranch);

router.get('/', authorize('settings:read'), getAllSettings);
router.put('/:key', authorize('settings:update'), updateSetting);

module.exports = router;
