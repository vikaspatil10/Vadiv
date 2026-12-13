'use strict';
const express = require('express');
const {
  listRolesHandler,
  listUsersHandler,
  createUserHandler,
  getUserHandler,
  updateUserHandler,
  resetUserPasswordHandler,
  deactivateUserHandler,
  deleteUserHandler,
} = require('../controllers/user.controller');
const {
  createUserSchema,
  updateUserSchema,
  listUsersQuerySchema,
  userIdParamsSchema,
  resetUserPasswordSchema,
} = require('../validators/user.validator');
const validate = require('../middlewares/validate');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const { passwordResetLimiter } = require('../middlewares/rateLimiter');

const router = express.Router();

// MUST be before /:id
router.get('/roles', authenticate, authorize('roles:read'), listRolesHandler);

router.get('/', authenticate, authorize('users:read'), validate(listUsersQuerySchema, 'query'), listUsersHandler);
router.post('/', authenticate, authorize('users:create'), validate(createUserSchema), createUserHandler);
router.get('/:id', authenticate, authorize('users:read'), getUserHandler);
router.put('/:id', authenticate, authorize('users:update'), validate(updateUserSchema), updateUserHandler);
router.post(
  '/:id/password-reset',
  authenticate,
  authorize('users:update'),
  passwordResetLimiter,
  validate(userIdParamsSchema, 'params'),
  validate(resetUserPasswordSchema),
  resetUserPasswordHandler
);
router.patch('/:id/deactivate', authenticate, authorize('users:update'), deactivateUserHandler);
router.delete('/:id', authenticate, authorize('users:delete'), deleteUserHandler);

module.exports = router;
