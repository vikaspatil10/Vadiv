'use strict';
const express = require('express');
const { loginHandler, refreshHandler, logoutHandler, changePasswordHandler } = require('../controllers/auth.controller');
const { loginSchema, refreshSchema, logoutSchema, changePasswordSchema } = require('../validators/auth.validator');
const validate = require('../middlewares/validate');
const authenticate = require('../middlewares/authenticate');
const { authLimiter, passwordResetLimiter } = require('../middlewares/rateLimiter');

const router = express.Router();

/**
 * POST /api/v1/auth/login
 * Rate-limited (5 req / 15 min per IP via authLimiter).
 * Validates body with loginSchema before reaching the controller.
 * Requirements: 1.1, 1.2, 1.7
 */
router.post('/login', authLimiter, validate(loginSchema), loginHandler);

/**
 * POST /api/v1/auth/refresh
 * Rate-limited (same authLimiter) to prevent token-farming.
 * Requirements: 1.3, 1.4
 */
router.post('/refresh', authLimiter, validate(refreshSchema), refreshHandler);

/**
 * POST /api/v1/auth/logout
 * Requires a valid Bearer access token.
 * Requirement: 1.6
 */
router.post('/logout', authenticate, validate(logoutSchema), logoutHandler);
router.post('/change-password', authenticate, passwordResetLimiter, validate(changePasswordSchema), changePasswordHandler);

module.exports = router;
