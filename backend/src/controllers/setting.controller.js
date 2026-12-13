'use strict';
const settingRepo = require('../repositories/setting.repository');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse } = require('../utils/response');

const getAllSettings = asyncHandler(async (req, res) => {
  const settings = await settingRepo.findAll(req.branchId);
  return successResponse(res, settings, 'Settings retrieved');
});

const updateSetting = asyncHandler(async (req, res) => {
  const { key } = req.params;
  const { value } = req.body;
  const setting = await settingRepo.upsert(req.branchId, key, value, req.user.id);
  return successResponse(res, setting, 'Setting updated');
});

module.exports = { getAllSettings, updateSetting };
