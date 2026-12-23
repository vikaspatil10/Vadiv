'use strict';
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const userRepo = require('../repositories/user.repository');
const auditLog = require('./auditLog.service');
const authenticate = require('../middlewares/authenticate');
const { invalidateSocketUser } = require('../sockets/auth.socket');
const { disconnectUserSockets } = require('../sockets/io');
const { AuthenticationError, AppError } = require('../utils/errors');

const hashRefreshToken = (token) =>
  crypto.createHash('sha256').update(String(token)).digest('hex');

const safeCompareHex = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
};

/**
 * Number of failed login attempts before the account is locked.
 * Requirement 1.7
 */
const MAX_LOGIN_ATTEMPTS = 5;

/**
 * Lock duration in milliseconds (15 minutes).
 * Requirement 1.7
 */
const LOCK_DURATION_MS = 15 * 60 * 1000;

/**
 * Issue a signed JWT access token.
 * Expiry: 15 minutes (config.jwt.accessExpiry, default '15m').
 * Requirement 21.7
 *
 * @param {{ id: string, role: string, permissions: string[] }} payload
 * @returns {string}
 */
const signAccessToken = (payload) =>
  jwt.sign(payload, config.jwt.accessSecret, { algorithm: 'HS256', expiresIn: config.jwt.accessExpiry });

/**
 * Issue a signed JWT refresh token.
 * Expiry: 7 days (config.jwt.refreshExpiry, default '7d').
 * Requirement 21.7
 *
 * @param {{ id: string }} payload
 * @returns {string}
 */
const signRefreshToken = (payload) =>
  jwt.sign(payload, config.jwt.refreshSecret, { algorithm: 'HS256', expiresIn: config.jwt.refreshExpiry });

/**
 * Compute the expiry Date for a refresh token by decoding its `exp` claim.
 * @param {string} token - signed JWT
 * @returns {Date}
 */
const refreshTokenExpiresAt = (token) => {
  const decoded = jwt.decode(token);
  return new Date(decoded.exp * 1000);
};

// ─── Login ────────────────────────────────────────────────────────────────────

/**
 * Authenticate a user with email + password.
 *
 * Flow:
 *  1. Look up user by email.
 *  2. If not found → 401 (generic message, Req 1.2).
 *  3. If account is inactive → 403.
 *  4. If account is locked → 429 (Req 1.7).
 *  5. Verify password with bcrypt.
 *  6. On failure → increment attempts; lock if threshold reached → 401 / 429.
 *  7. On success → reset attempts, issue JWT pair, store hashed refresh token.
 *
 * @param {string} email
 * @param {string} password
 * @returns {Promise<{ accessToken: string, refreshToken: string, user: object }>}
 */
const login = async (email, password) => {
  const user = await userRepo.findByEmail(email);

  // Generic 401 — do not reveal whether email or password was wrong (Req 1.2)
  if (!user) {
    throw new AuthenticationError('Invalid credentials');
  }

  // Verify password first so inactive/locked status is not leaked to unauthenticated callers
  const passwordMatch = await bcrypt.compare(password, user.passwordHash);

  // Account locked (Req 1.7)
  if (user.isLocked) {
    const retryAfterMs = user.lockUntil - Date.now();
    const retryAfterSec = Math.ceil(retryAfterMs / 1000);
    const err = new AppError(
      `Account is temporarily locked. Try again in ${Math.ceil(retryAfterSec / 60)} minute(s).`,
      429
    );
    err.retryAfter = retryAfterSec;
    throw err;
  }

  if (!passwordMatch) {
    // Atomically increment failed attempts
    const updatedUser = await userRepo.incrementLoginAttempts(user._id);
    const updatedAttempts = updatedUser?.loginAttempts ?? (user.loginAttempts || 0) + 1;

    if (updatedAttempts >= MAX_LOGIN_ATTEMPTS) {
      // Lock the account for LOCK_DURATION_MS (Req 1.7)
      const lockUntil = new Date(Date.now() + LOCK_DURATION_MS);
      await userRepo.setLockUntil(user._id, lockUntil);
      const err = new AppError(
        'Too many failed login attempts. Account locked for 15 minutes.',
        429
      );
      err.retryAfter = Math.ceil(LOCK_DURATION_MS / 1000);
      throw err;
    }

    // Generic 401 — do not reveal which field was wrong (Req 1.2)
    throw new AuthenticationError('Invalid credentials');
  }

  // Inactive account (Req 3.4) — checked only after password matches
  if (!user.isActive) {
    const err = new AppError('Account is inactive', 403);
    err.name = 'AuthorizationError';
    throw err;
  }

  const roleName = user.role?.name ?? '';
  const permissions = user.role?.permissions ?? [];

  if (roleName !== 'super_admin') {
    if (!user.branchId || user.branchId.isDeleted) {
      const err = new AppError('User is not assigned to an active branch', 403);
      err.name = 'AuthorizationError';
      throw err;
    }
    if (!user.branchId.isActive) {
      const err = new AppError('Assigned branch is inactive', 403);
      err.name = 'AuthorizationError';
      throw err;
    }
  }

  const branchObj = user.branchId
    ? { id: user.branchId._id.toString(), name: user.branchId.name, code: user.branchId.code }
    : null;
  const branchIdStr = branchObj ? branchObj.id : null;

  // Successful login — reset lockout state (Req 1.7)
  await userRepo.resetLoginAttempts(user._id);

  // Audit: USER_LOGIN
  auditLog.log({
    branchId: branchIdStr,
    actorId: user._id.toString(),
    actorRole: roleName,
    actionType: 'USER_LOGIN',
    resourceType: 'user',
    resourceId: user._id.toString(),
  });

  const accessToken = signAccessToken({
    id: user._id.toString(),
    role: roleName,
    permissions,
    branchId: branchIdStr,
    tv: user.tokenVersion ?? 0,
  });

  const refreshToken = signRefreshToken({ id: user._id.toString() });

  // Store SHA-256 hash of full refresh token (avoids bcrypt 72-byte truncation)
  const hashedRefreshToken = hashRefreshToken(refreshToken);
  await userRepo.addRefreshToken(user._id, {
    token: hashedRefreshToken,
    expiresAt: refreshTokenExpiresAt(refreshToken),
  });

  return {
    accessToken,
    refreshToken,
    user: {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: roleName,
      branchId: branchIdStr,
      branch: branchObj,
    },
  };
};

// ─── Refresh ──────────────────────────────────────────────────────────────────

/**
 * Exchange a valid refresh token for a new access token.
 *
 * Flow:
 *  1. Verify JWT signature and expiry.
 *  2. Load user and check account is active.
 *  3. Find the matching hashed token in the user's refreshTokens array.
 *  4. Issue a new access token.
 *
 * Requirement 1.3, 1.4
 *
 * @param {string} refreshToken
 * @returns {Promise<{ accessToken: string }>}
 */
const refresh = async (refreshToken) => {
  // Verify JWT signature + expiry (Req 1.4)
  let decoded;
  try {
    decoded = jwt.verify(refreshToken, config.jwt.refreshSecret, { algorithms: ['HS256'] });
  } catch {
    throw new AuthenticationError('Invalid or expired refresh token');
  }

  const user = await userRepo.findById(decoded.id);
  if (!user || !user.isActive) {
    throw new AuthenticationError('Invalid or expired refresh token');
  }

  // Find the matching stored hash (Req 1.6 — revocation check)
  const now = new Date();
  const validTokenEntry = await findMatchingRefreshToken(user.refreshTokens, refreshToken, now);

  if (!validTokenEntry) {
    throw new AuthenticationError('Invalid or expired refresh token');
  }

  // Issue new access token with current role + permissions + branch (Req 1.3)
  const roleName = user.role?.name ?? '';
  const permissions = user.role?.permissions ?? [];
  if (roleName !== 'super_admin' && (!user.branchId || user.branchId.isDeleted || !user.branchId.isActive)) {
    throw new AuthenticationError('Assigned branch is inactive');
  }
  const branchIdStr = user.branchId?._id ? user.branchId._id.toString() : null;

  const accessToken = signAccessToken({
    id: user._id.toString(),
    role: roleName,
    permissions,
    branchId: branchIdStr,
    tv: user.tokenVersion ?? 0,
  });

  return { accessToken };
};

// ─── Logout ───────────────────────────────────────────────────────────────────

/**
 * Invalidate a refresh token so it cannot be reused.
 *
 * Flow:
 *  1. Verify JWT signature (ignore expiry — allow logout of expired tokens).
 *  2. Load user.
 *  3. Find and remove the matching hashed token from the array.
 *
 * Requirement 1.6
 *
 * @param {string} userId - from req.user (authenticated)
 * @param {string} refreshToken
 * @returns {Promise<void>}
 */
const logout = async (userId, refreshToken) => {
  const user = await userRepo.findById(userId);
  if (!user) {
    // Nothing to do — user not found
    return;
  }

  // Find the matching hash and remove it
  const now = new Date();
  const matchedEntry = await findMatchingRefreshToken(user.refreshTokens, refreshToken, now);

  if (matchedEntry) {
    await userRepo.removeRefreshToken(user._id, matchedEntry.token);
  }
  // Audit: USER_LOGOUT
  auditLog.log({
    branchId: user.branchId?._id ? user.branchId._id.toString() : null,
    actorId: userId,
    actorRole: user.role?.name ?? '',
    actionType: 'USER_LOGOUT',
    resourceType: 'user',
    resourceId: userId,
  });
  // If token not found, silently succeed (idempotent logout)
};

// ─── Change Own Password ──────────────────────────────────────────────────────

const changePassword = async (userId, currentPassword, newPassword) => {
  const user = await userRepo.findById(userId);
  if (!user || !user.isActive) {
    throw new AuthenticationError('User not found or inactive');
  }

  const matches = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!matches) {
    throw new AuthenticationError('Current password is incorrect');
  }

  const passwordHash = await bcrypt.hash(newPassword, 12);
  await userRepo.updateById(user._id, {
    $set: { passwordHash, refreshTokens: [], loginAttempts: 0 },
    $inc: { tokenVersion: 1 },
    $unset: { lockUntil: '' },
  });
  authenticate.invalidateAuthUser(userId);
  invalidateSocketUser(userId);
  disconnectUserSockets(userId);

  auditLog.log({
    branchId: user.branchId?._id ? user.branchId._id.toString() : null,
    actorId: userId,
    actorRole: user.role?.name ?? '',
    actionType: 'USER_PASSWORD_RESET',
    resourceType: 'user',
    resourceId: userId,
  });
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Iterate through stored refresh token hashes and find one that matches
 * the provided plain-text token and has not expired.
 *
 * @param {Array<{ token: string, expiresAt: Date }>} storedTokens
 * @param {string} plainToken
 * @param {Date} now
 * @returns {Promise<{ token: string, expiresAt: Date }|null>}
 */
const findMatchingRefreshToken = async (storedTokens, plainToken, now) => {
  const candidateHash = hashRefreshToken(plainToken);
  for (const entry of storedTokens) {
    if (entry.expiresAt < now) continue; // skip expired entries
    if (safeCompareHex(entry.token, candidateHash)) return entry;
  }
  return null;
};

module.exports = { login, refresh, logout, changePassword };
