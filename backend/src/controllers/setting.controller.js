'use strict';
const Joi = require('joi');
const settingRepo = require('../repositories/setting.repository');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse } = require('../utils/response');
const { ValidationError } = require('../utils/errors');

const SETTING_VALUE_SCHEMAS = {
  restaurantName: Joi.string().trim().min(1).max(120).required(),
  currencySymbol: Joi.string().trim().allow('').max(10).required(),
  invoiceFooter: Joi.string().trim().allow('').max(300).required(),
  maxDiscountPercentage: Joi.number().min(0).max(100).required(),
  gstSlabs: Joi.array().items(Joi.number().min(0).max(1)).min(1).max(10).required(),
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
  return successResponse(res, setting, 'Setting updated');
});

module.exports = { getAllSettings, updateSetting };
