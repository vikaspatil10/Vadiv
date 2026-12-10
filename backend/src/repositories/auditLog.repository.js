'use strict';
const AuditLog = require('../models/AuditLog');

const create = (data) => AuditLog.create(data);

const findAll = async ({ actorId, actionType, resourceType, from, to, skip, pageSize }) => {
  const filter = {};
  if (actorId) filter.actorId = actorId;
  if (actionType) filter.actionType = actionType;
  if (resourceType) filter.resourceType = resourceType;
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = new Date(from);
    if (to) filter.createdAt.$lte = new Date(to);
  }

  const [logs, total] = await Promise.all([
    AuditLog.find(filter)
      .populate('actorId', 'name email')
      .skip(skip)
      .limit(pageSize)
      .sort({ createdAt: -1 })
      .lean(),
    AuditLog.countDocuments(filter),
  ]);

  return { logs, total };
};

const findById = (id) => AuditLog.findById(id).populate('actorId', 'name email').lean();

module.exports = { create, findAll, findById };
