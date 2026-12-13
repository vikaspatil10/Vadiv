'use strict';
const auditLogRepo = require('../repositories/auditLog.repository');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse, paginatedResponse } = require('../utils/response');
const { parsePagination } = require('../utils/pagination');
const { NotFoundError } = require('../utils/errors');

const listAuditLogsHandler = asyncHandler(async (req, res) => {
  const { page, pageSize, skip } = parsePagination(req.query);
  const { actorId, actionType, resourceType, from, to } = req.query;
  const { logs, total } = await auditLogRepo.findAll({
    branchId: req.branchId,
    actorId,
    actionType,
    resourceType,
    from,
    to,
    skip,
    pageSize,
  });
  return paginatedResponse(res, logs, 'Audit logs retrieved', page, pageSize, total);
});

const getAuditLogHandler = asyncHandler(async (req, res) => {
  const log = await auditLogRepo.findById(req.params.id, req.branchId);
  if (!log) throw new NotFoundError('Audit log');
  return successResponse(res, log, 'Audit log retrieved');
});

module.exports = { listAuditLogsHandler, getAuditLogHandler };
