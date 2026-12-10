'use strict';
const bcrypt = require('bcryptjs');
const userRepo = require('../repositories/user.repository');
const Role = require('../models/Role');
const { NotFoundError, ConflictError } = require('../utils/errors');
const { parsePagination } = require('../utils/pagination');

/**
 * bcrypt cost factor for password hashing.
 * Requirement 1.5 — minimum cost factor of 12.
 */
const BCRYPT_COST = 12;

// ─── Create User ──────────────────────────────────────────────────────────────

/**
 * Create a new user account.
 *
 * Flow:
 *  1. Verify the role ObjectId exists.
 *  2. Check for duplicate email.
 *  3. Hash the password with bcrypt (cost 12).
 *  4. Persist the user with createdBy set to the acting admin's ID.
 *
 * Requirements: 2.8, 3.1, 3.2
 *
 * @param {object} data
 * @param {string} data.name
 * @param {string} data.email
 * @param {string} data.password  - plain-text password
 * @param {string} data.role      - Role ObjectId string
 * @param {string} [data.phone]
 * @param {string} createdBy      - Admin user ObjectId string
 * @returns {Promise<object>}     - created user document (passwordHash stripped by toJSON)
 */
const createUser = async ({ name, email, password, role, phone }, createdBy) => {
  // Verify role exists
  const roleDoc = await Role.findById(role).lean();
  if (!roleDoc) {
    throw new NotFoundError('Role');
  }

  // Check for duplicate email
  const existing = await userRepo.findByEmail(email);
  if (existing) {
    throw new ConflictError('A user with this email already exists');
  }

  // Hash password (Req 1.5)
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

  const user = await userRepo.create({
    name,
    email,
    passwordHash,
    phone: phone || undefined,
    role,
    createdBy,
  });

  // Return populated user
  return userRepo.findById(user._id.toString());
};

// ─── Get User By ID ───────────────────────────────────────────────────────────

/**
 * Retrieve a single user by their ObjectId.
 * Throws NotFoundError if the user does not exist or is soft-deleted.
 *
 * Requirement: 3.1
 *
 * @param {string} id
 * @returns {Promise<object>}
 */
const getUserById = async (id) => {
  const user = await userRepo.findById(id);
  if (!user) {
    throw new NotFoundError('User');
  }
  return user;
};

// ─── List Users ───────────────────────────────────────────────────────────────

/**
 * Return a paginated, optionally filtered list of users.
 *
 * Supported query params:
 *   - page, pageSize  (pagination)
 *   - role            (filter by role name, e.g. 'admin')
 *   - isActive        (filter by active status)
 *
 * Requirement: 3.6
 *
 * @param {object} query - Express req.query
 * @returns {Promise<{ users: Array, page: number, pageSize: number, total: number }>}
 */
const listUsers = async (query) => {
  const { page, pageSize, skip } = parsePagination(query);
  const { role, isActive } = query;

  // isActive may arrive as a string from query params; coerce to boolean
  let isActiveFilter;
  if (isActive !== undefined && isActive !== '') {
    isActiveFilter = isActive === true || isActive === 'true';
  }

  const { users, total } = await userRepo.findAll({
    role,
    isActive: isActiveFilter,
    skip,
    pageSize,
  });

  return { users, page, pageSize, total };
};

// ─── Update User ──────────────────────────────────────────────────────────────

/**
 * Update a user's name, email, phone, and/or role.
 *
 * Requirement: 3.3
 *
 * @param {string} id
 * @param {object} updates  - { name?, email?, phone?, role? }
 * @param {string} updatedBy - Admin user ObjectId string
 * @returns {Promise<object>}
 */
const updateUser = async (id, updates, updatedBy) => {
  const user = await userRepo.findById(id);
  if (!user) {
    throw new NotFoundError('User');
  }

  // If role is being changed, verify the new role exists
  if (updates.role) {
    const roleDoc = await Role.findById(updates.role).lean();
    if (!roleDoc) {
      throw new NotFoundError('Role');
    }
  }

  // If email is being changed, check for duplicates
  if (updates.email && updates.email !== user.email) {
    const existing = await userRepo.findByEmail(updates.email);
    if (existing) {
      throw new ConflictError('A user with this email already exists');
    }
  }

  const updated = await userRepo.updateById(id, {
    $set: { ...updates, updatedBy },
  });

  if (!updated) {
    throw new NotFoundError('User');
  }

  return userRepo.findById(id);
};

// ─── Deactivate User ──────────────────────────────────────────────────────────

/**
 * Deactivate a user account (set isActive = false).
 * Deactivated users cannot log in (Req 3.4).
 *
 * Requirement: 3.4
 *
 * @param {string} id
 * @param {string} updatedBy - Admin user ObjectId string
 * @returns {Promise<object>}
 */
const deactivateUser = async (id, updatedBy) => {
  const user = await userRepo.findById(id);
  if (!user) {
    throw new NotFoundError('User');
  }

  const updated = await userRepo.updateById(id, {
    $set: { isActive: false, updatedBy },
  });

  if (!updated) {
    throw new NotFoundError('User');
  }

  return userRepo.findById(id);
};

// ─── Soft Delete User ─────────────────────────────────────────────────────────

/**
 * Soft-delete a user account.
 * Sets isDeleted=true and deletedAt=now. Does NOT remove from DB.
 *
 * Requirement: 3.5
 *
 * @param {string} id
 * @param {string} deletedBy - Admin user ObjectId string
 * @returns {Promise<object>}
 */
const softDeleteUser = async (id, deletedBy) => {
  // Use findById which excludes isDeleted=true docs
  const user = await userRepo.findById(id);
  if (!user) {
    throw new NotFoundError('User');
  }

  const deleted = await userRepo.softDelete(id, deletedBy);
  if (!deleted) {
    throw new NotFoundError('User');
  }

  return deleted;
};

module.exports = {
  createUser,
  getUserById,
  listUsers,
  updateUser,
  deactivateUser,
  softDeleteUser,
};
