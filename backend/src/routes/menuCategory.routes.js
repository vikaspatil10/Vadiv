'use strict';
const express = require('express');
const {
  listCategoriesHandler,
  createCategoryHandler,
  getCategoryHandler,
  updateCategoryHandler,
  deleteCategoryHandler,
} = require('../controllers/menuCategory.controller');
const {
  createCategorySchema,
  updateCategorySchema,
} = require('../validators/menuCategory.validator');
const validate = require('../middlewares/validate');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const requireBranch = require('../middlewares/requireBranch');

const router = express.Router();

router.use(authenticate, requireBranch);

router.get('/', authorize('menu:read'), listCategoriesHandler);
router.post('/', authorize('menu:create'), validate(createCategorySchema), createCategoryHandler);
router.get('/:id', authorize('menu:read'), getCategoryHandler);
router.put('/:id', authorize('menu:update'), validate(updateCategorySchema), updateCategoryHandler);
router.delete('/:id', authorize('menu:delete'), deleteCategoryHandler);

module.exports = router;
