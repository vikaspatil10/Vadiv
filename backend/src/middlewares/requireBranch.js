'use strict';
const { ValidationError } = require('../utils/errors');

/**
 * Ensures an effective branch context is available on req.branchId.
 * Branch users always have req.branchId from their assigned branch.
 * Super admins must supply X-Branch-Id to operate on branch-scoped resources.
 */
const requireBranch = (req, _res, next) => {
  if (!req.branchId) {
    return next(
      new ValidationError('Branch context is required. Please select a branch first.', [
        { field: 'branchId', message: 'Select a branch to continue', code: 'BRANCH_REQUIRED' },
      ])
    );
  }
  next();
};

module.exports = requireBranch;
