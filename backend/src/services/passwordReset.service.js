'use strict';
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const auditLog = require('./auditLog.service');
const authenticate = require('../middlewares/authenticate');
const { invalidateSocketUser } = require('../sockets/auth.socket');
const { disconnectUserSockets } = require('../sockets/io');
const { NotFoundError, AuthorizationError } = require('../utils/errors');

const BCRYPT_COST = 12;

const resetPassword = async (targetUserId, password, actor) => {
  const user = await User.findOne({ _id: targetUserId, isDeleted: false }).populate('role');
  if (!user) throw new NotFoundError('User');

  if (actor.role !== 'super_admin') {
    if (user.role?.name === 'super_admin') {
      throw new AuthorizationError('Cannot reset super admin password');
    }
    const targetBranchId = user.branchId?.toString() || null;
    if (!actor.branchId || targetBranchId !== actor.branchId) {
      throw new NotFoundError('User');
    }
  }

  user.passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  user.refreshTokens = [];
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  user.loginAttempts = 0;
  user.lockUntil = undefined;
  await user.save();

  const uid = user._id.toString();
  authenticate.invalidateAuthUser(uid);
  invalidateSocketUser(uid);
  disconnectUserSockets(uid);

  auditLog.log({
    branchId: user.branchId || null,
    actorId: actor.id,
    actorRole: actor.role,
    actionType: 'USER_PASSWORD_RESET',
    resourceType: 'user',
    resourceId: user._id,
  });

  return { userId: user._id.toString() };
};

module.exports = { resetPassword };
