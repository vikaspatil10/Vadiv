'use strict';
const express = require('express');
const {
  listBranchesHandler,
  getBranchHandler,
  createBranchHandler,
  updateBranchHandler,
  deleteBranchHandler,
} = require('../controllers/branch.controller');
const {
  createBranchSchema,
  updateBranchSchema,
  listBranchesQuerySchema,
} = require('../validators/branch.validator');
const validate = require('../middlewares/validate');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');

const router = express.Router();

router.get('/', authenticate, authorize('branches:read'), validate(listBranchesQuerySchema, 'query'), listBranchesHandler);
router.post('/', authenticate, authorize('branches:create'), validate(createBranchSchema), createBranchHandler);
router.get('/:id', authenticate, authorize('branches:read'), getBranchHandler);
router.put('/:id', authenticate, authorize('branches:update'), validate(updateBranchSchema), updateBranchHandler);
router.delete('/:id', authenticate, authorize('branches:delete'), deleteBranchHandler);

module.exports = router;
