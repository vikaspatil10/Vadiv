'use strict';
const User = require('../models/User');
const Role = require('../models/Role');

/**
 * User repository — all Mongoose queries for the users collection.
 * No business logic here; only data access.
 */

/**
 * Find a user by email address (case-insensitive via model's lowercase transform).
 * Populates the role document so callers can access role.name and role.permissions.
 * @param {string} email
 * @returns {Promise<import('../models/User').default|null>}
 */
const findByEmail = (email) =>
  User.findOne({ email: email.toLowerCase().trim(), isDeleted: false })
    .populate('role')
    .populate('branchId', 'name code isActive isDeleted');

/**
 * Find a user by their MongoDB ObjectId.
 * Populates the role and branch documents.
 * @param {string} id
 * @returns {Promise<import('../models/User').default|null>}
 */
const findById = (id) =>
  User.findOne({ _id: id, isDeleted: false })
    .populate('role')
    .populate('branchId', 'name code isActive isDeleted');

/**
 * Create a new user document.
 * @param {object} data - fields matching the User schema
 * @returns {Promise<import('../models/User').default>}
 */
const create = (data) => User.create(data);

/**
 * Update a user by ID using a MongoDB update expression.
 * Returns the updated document.
 * @param {string} id
 * @param {object} update - MongoDB update operators (e.g. { $set: {...} })
 * @returns {Promise<import('../models/User').default|null>}
 */
const updateById = (id, update) =>
  User.findByIdAndUpdate(id, update, { new: true, runValidators: true });

/**
 * Append a hashed refresh token entry to the user's refreshTokens array.
 * @param {string} id - user ObjectId
 * @param {{ token: string, expiresAt: Date }} tokenEntry
 * @returns {Promise<import('../models/User').default|null>}
 */
const MAX_SESSIONS_PER_USER = 5;

const addRefreshToken = async (id, tokenEntry) => {
  await User.updateOne({ _id: id }, { $pull: { refreshTokens: { expiresAt: { $lte: new Date() } } } });
  return User.findByIdAndUpdate(
    id,
    { $push: { refreshTokens: { $each: [tokenEntry], $slice: -MAX_SESSIONS_PER_USER } } },
    { new: true }
  );
};

/**
 * Remove a specific hashed refresh token from the user's refreshTokens array.
 * Matches by the stored hash value.
 * @param {string} id - user ObjectId
 * @param {string} hashedToken - the bcrypt hash stored in the DB
 * @returns {Promise<import('../models/User').default|null>}
 */
const removeRefreshToken = (id, hashedToken) =>
  User.findByIdAndUpdate(
    id,
    { $pull: { refreshTokens: { token: hashedToken } } },
    { new: true }
  );

/**
 * Atomically increment the loginAttempts counter by 1.
 * @param {string} id - user ObjectId
 * @returns {Promise<import('../models/User').default|null>}
 */
const incrementLoginAttempts = (id) =>
  User.findByIdAndUpdate(
    id,
    { $inc: { loginAttempts: 1 } },
    { new: true }
  );

/**
 * Reset loginAttempts to 0 and clear lockUntil.
 * Called after a successful login.
 * @param {string} id - user ObjectId
 * @returns {Promise<import('../models/User').default|null>}
 */
const resetLoginAttempts = (id) =>
  User.findByIdAndUpdate(
    id,
    { $set: { loginAttempts: 0 }, $unset: { lockUntil: '' } },
    { new: true }
  );

/**
 * Set the lockUntil timestamp to lock the account until the given date.
 * @param {string} id - user ObjectId
 * @param {Date} until
 * @returns {Promise<import('../models/User').default|null>}
 */
const setLockUntil = (id, until) =>
  User.findByIdAndUpdate(
    id,
    { $set: { lockUntil: until } },
    { new: true }
  );

/**
 * Find all users with optional filters and pagination.
 * Excludes soft-deleted users by default.
 *
 * @param {object} options
 * @param {string} [options.role]       - Role name to filter by (e.g. 'admin')
 * @param {boolean} [options.isActive]  - Filter by active status
 * @param {number} options.skip         - Number of documents to skip
 * @param {number} options.pageSize     - Max documents to return
 * @returns {Promise<{ users: Array, total: number }>}
 */
const findAll = async ({ role, isActive, branchId, excludeRoleNames, skip, pageSize }) => {
  const filter = { isDeleted: false };

  if (branchId) {
    filter.branchId = branchId;
  }

  if (typeof isActive === 'boolean') {
    filter.isActive = isActive;
  }

  if (role) {
    // Resolve role name → ObjectId so we can filter on the role field
    const roleDoc = await Role.findOne({ name: role.toLowerCase().trim() }).select('_id').lean();
    if (roleDoc) {
      filter.role = roleDoc._id;
    } else {
      // No matching role → return empty result set
      return { users: [], total: 0 };
    }
  } else if (Array.isArray(excludeRoleNames) && excludeRoleNames.length > 0) {
    const excludedRoles = await Role.find({ name: { $in: excludeRoleNames } }).select('_id').lean();
    if (excludedRoles.length > 0) {
      filter.role = { $nin: excludedRoles.map((r) => r._id) };
    }
  }

  const [users, total] = await Promise.all([
    User.find(filter)
      .select('-passwordHash -refreshTokens -tokenVersion -loginAttempts -lockUntil')
      .populate('role', 'name permissions')
      .populate('branchId', 'name code isActive')
      .populate('createdBy', 'name email')
      .skip(skip)
      .limit(pageSize)
      .sort({ createdAt: -1 })
      .lean(),
    User.countDocuments(filter),
  ]);

  return { users, total };
};

/**
 * Soft-delete a user by setting isDeleted=true and deletedAt=now.
 * Does NOT remove the document from the database.
 *
 * @param {string} id - user ObjectId
 * @param {string} deletedBy - actor user ObjectId (for audit trail)
 * @returns {Promise<import('../models/User').default|null>}
 */
const softDelete = (id, deletedBy) =>
  User.findByIdAndUpdate(
    id,
    {
      $set: {
        isDeleted: true,
        deletedAt: new Date(),
        updatedBy: deletedBy,
      },
    },
    { new: true }
  );

module.exports = {
  findByEmail,
  findById,
  create,
  updateById,
  addRefreshToken,
  removeRefreshToken,
  incrementLoginAttempts,
  resetLoginAttempts,
  setLockUntil,
  findAll,
  softDelete,
};
