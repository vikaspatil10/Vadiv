'use strict';
const bcrypt = require('bcryptjs');
const userRepo = require('../repositories/user.repository');
const branchRepo = require('../repositories/branch.repository');
const Role = require('../models/Role');
const authenticate = require('../middlewares/authenticate');
const { invalidateSocketUser } = require('../sockets/auth.socket');
const { disconnectUserSockets } = require('../sockets/io');
const { NotFoundError, ConflictError, AuthorizationError, ValidationError } = require('../utils/errors');
const { parsePagination } = require('../utils/pagination');

const BCRYPT_COST = 12;

const resolveTargetBranch = async (actor, requestedBranchId, roleName) => {
  if (roleName === 'super_admin') {
    if (actor.role !== 'super_admin') {
      throw new AuthorizationError('Only super admin can assign super_admin role');
    }
    return null;
  }

  if (actor.role === 'super_admin') {
    const targetBranchId = requestedBranchId || actor.branchId;
    if (!targetBranchId) {
      throw new ValidationError('Branch is required for non-super-admin users', [
        { field: 'branchId', message: 'Branch is required', code: 'BRANCH_REQUIRED' },
      ]);
    }
    const branch = await branchRepo.findById(targetBranchId);
    if (!branch) throw new NotFoundError('Branch');
    return branch._id.toString();
  }

  return actor.branchId;
};

const assertCanAccessUser = (actor, targetUser) => {
  if (actor.role === 'super_admin') return;
  if (targetUser.role?.name === 'super_admin') {
    throw new AuthorizationError('Cannot manage super admin accounts');
  }
  const targetBranchId = targetUser.branchId?._id?.toString() || targetUser.branchId?.toString() || null;
  if (!actor.branchId || targetBranchId !== actor.branchId) {
    throw new NotFoundError('User');
  }
};

const listRoles = async (actorRole) => {
  const filter = actorRole === 'super_admin' ? {} : { name: { $ne: 'super_admin' } };
  return Role.find(filter).select('_id name permissions').sort({ name: 1 }).lean();
};

const createUser = async ({ name, email, password, role, phone, branchId }, actor) => {
  const roleDoc = await Role.findById(role).lean();
  if (!roleDoc) throw new NotFoundError('Role');

  const resolvedBranchId = await resolveTargetBranch(actor, branchId, roleDoc.name);

  const existing = await userRepo.findByEmail(email);
  if (existing) {
    throw new ConflictError('A user with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

  const user = await userRepo.create({
    name,
    email,
    passwordHash,
    phone: phone || undefined,
    role,
    branchId: resolvedBranchId,
    createdBy: actor.id,
  });

  return userRepo.findById(user._id.toString());
};

const getUserById = async (id, actor) => {
  const user = await userRepo.findById(id);
  if (!user) throw new NotFoundError('User');
  assertCanAccessUser(actor, user);
  return user;
};

const listUsers = async (query, actor) => {
  const { page, pageSize, skip } = parsePagination(query);
  const { role, isActive } = query;

  if (actor.role !== 'super_admin' && role === 'super_admin') {
    return { users: [], page, pageSize, total: 0 };
  }

  let isActiveFilter;
  if (isActive !== undefined && isActive !== '') {
    isActiveFilter = isActive === true || isActive === 'true';
  }

  const branchIdFilter =
    role === 'super_admin'
      ? undefined
      : actor.role === 'super_admin'
        ? (query.branchId || actor.effectiveBranchId || undefined)
        : actor.branchId;

  const excludeRoleNames = actor.role === 'super_admin' ? undefined : ['super_admin'];

  const { users, total } = await userRepo.findAll({
    role,
    isActive: isActiveFilter,
    branchId: branchIdFilter,
    excludeRoleNames,
    skip,
    pageSize,
  });

  return { users, page, pageSize, total };
};

const updateUser = async (id, updates, actor) => {
  const user = await userRepo.findById(id);
  if (!user) throw new NotFoundError('User');
  assertCanAccessUser(actor, user);

  let targetRoleName = user.role?.name;
  if (updates.role) {
    const roleDoc = await Role.findById(updates.role).lean();
    if (!roleDoc) throw new NotFoundError('Role');
    if (roleDoc.name === 'super_admin' && actor.role !== 'super_admin') {
      throw new AuthorizationError('Only super admin can assign super_admin role');
    }
    targetRoleName = roleDoc.name;
  }

  const nextUpdates = { ...updates };
  if (actor.role !== 'super_admin') {
    delete nextUpdates.branchId;
  } else if (targetRoleName === 'super_admin') {
    nextUpdates.branchId = null;
  } else if (nextUpdates.branchId) {
    const branch = await branchRepo.findById(nextUpdates.branchId);
    if (!branch) throw new NotFoundError('Branch');
  }

  if (nextUpdates.email && nextUpdates.email !== user.email) {
    const existing = await userRepo.findByEmail(nextUpdates.email);
    if (existing) {
      throw new ConflictError('A user with this email already exists');
    }
  }

  const updated = await userRepo.updateById(id, {
    $set: { ...nextUpdates, updatedBy: actor.id },
  });
  if (!updated) throw new NotFoundError('User');
  authenticate.invalidateAuthUser(id);
  invalidateSocketUser(id);

  return userRepo.findById(id);
};

const deactivateUser = async (id, actor) => {
  const user = await userRepo.findById(id);
  if (!user) throw new NotFoundError('User');
  assertCanAccessUser(actor, user);

  const updated = await userRepo.updateById(id, {
    $set: { isActive: false, updatedBy: actor.id, refreshTokens: [] },
    $inc: { tokenVersion: 1 },
  });
  if (!updated) throw new NotFoundError('User');
  authenticate.invalidateAuthUser(id);
  invalidateSocketUser(id);
  disconnectUserSockets(id);

  return userRepo.findById(id);
};

const softDeleteUser = async (id, actor) => {
  const user = await userRepo.findById(id);
  if (!user) throw new NotFoundError('User');
  assertCanAccessUser(actor, user);

  const deleted = await userRepo.softDelete(id, actor.id);
  if (!deleted) throw new NotFoundError('User');
  authenticate.invalidateAuthUser(id);
  invalidateSocketUser(id);
  disconnectUserSockets(id);

  return deleted;
};

module.exports = {
  listRoles,
  createUser,
  getUserById,
  listUsers,
  updateUser,
  deactivateUser,
  softDeleteUser,
};
