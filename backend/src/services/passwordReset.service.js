'use strict';

const bcrypt = require('bcryptjs');
const User = require('../models/User');
const auditLog = require('./auditLog.service');
const { NotFoundError } = require('../utils/errors');

const BCRYPT_COST = 12;

const resetPassword = async (targetUserId, password, requestedBy) => {
  const user = await User.findOne({ _id: targetUserId, isDeleted: false }).populate('role');
  if (!user) throw new NotFoundError('User');

  user.passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  user.refreshTokens = [];
  user.loginAttempts = 0;
  user.lockUntil = undefined;
  await user.save();

  auditLog.log({
    actorId: requestedBy,
    actorRole: 'admin',
    actionType: 'USER_PASSWORD_RESET',
    resourceType: 'user',
    resourceId: user._id,
  });

  return { userId: user._id.toString() };
};

module.exports = { resetPassword };