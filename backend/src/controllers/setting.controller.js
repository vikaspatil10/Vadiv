'use strict';
const Joi = require('joi');
const settingRepo = require('../repositories/setting.repository');
const branchRepo = require('../repositories/branch.repository');
const authenticate = require('../middlewares/authenticate');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse } = require('../utils/response');
const { ValidationError } = require('../utils/errors');

const SETTING_VALUE_SCHEMAS = {
  restaurantName: Joi.string().trim().min(1).max(120).required(),
  currencySymbol: Joi.string().trim().allow('').max(10).required(),
  invoiceFooter: Joi.string().trim().allow('').max(300).required(),
  maxDiscountPercentage: Joi.number().min(0).max(100).required(),
  gstSlabs: Joi.array().items(Joi.number().min(0).max(1)).min(1).max(10).required(),
  phoneNumber: Joi.string().trim().allow('').max(30).required(),
  gstNumber: Joi.string().trim().allow('').max(40).required(),
  foodLicenseNumber: Joi.string().trim().allow('').max(50).required(),
};

const getAllSettings = asyncHandler(async (req, res) => {
  const settings = await settingRepo.findAll(req.branchId);
  return successResponse(res, settings, 'Settings retrieved');
});

const updateSetting = asyncHandler(async (req, res) => {
  const { key } = req.params;
  const schema = SETTING_VALUE_SCHEMAS[key];
  if (!schema) {
    throw new ValidationError(`Unsupported setting key '${key}'`, [
      { field: 'key', message: 'Setting key is not allowed', code: 'INVALID_SETTING_KEY' },
    ]);
  }

  const { error, value } = schema.validate(req.body?.value);
  if (error) {
    throw new ValidationError(`Invalid value for setting '${key}'`, [
      { field: 'value', message: error.message, code: 'INVALID_SETTING_VALUE' },
    ]);
  }

  const setting = await settingRepo.upsert(req.branchId, key, value, req.user.id);

  // Keep Branch document phone / gstNumber in sync with per-branch billing settings
  if (key === 'phoneNumber' || key === 'gstNumber') {
    const branchField = key === 'phoneNumber' ? 'phone' : 'gstNumber';
    const updateOp = value
      ? { $set: { [branchField]: value, updatedBy: req.user.id } }
      : { $set: { updatedBy: req.user.id }, $unset: { [branchField]: '' } };
    await branchRepo.updateById(req.branchId, updateOp);
    authenticate.invalidateAuthBranch(req.branchId);
  }

  return successResponse(res, setting, 'Setting updated');
});

module.exports = { getAllSettings, updateSetting };
