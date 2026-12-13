'use strict';
const express = require('express');
const {
  listTablesHandler,
  createTableHandler,
  getTableHandler,
  updateTableHandler,
  deleteTableHandler,
} = require('../controllers/table.controller');
const {
  createTableSchema,
  updateTableSchema,
  listTablesQuerySchema,
} = require('../validators/table.validator');
const validate = require('../middlewares/validate');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const requireBranch = require('../middlewares/requireBranch');

const router = express.Router();

router.use(authenticate, requireBranch);

router.get('/', authorize('tables:read'), validate(listTablesQuerySchema, 'query'), listTablesHandler);
router.post('/', authorize('tables:create'), validate(createTableSchema), createTableHandler);
router.get('/:id', authorize('tables:read'), getTableHandler);
router.put('/:id', authorize('tables:update'), validate(updateTableSchema), updateTableHandler);
router.delete('/:id', authorize('tables:delete'), deleteTableHandler);

module.exports = router;
