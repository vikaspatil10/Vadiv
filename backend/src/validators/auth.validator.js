'use strict';
const Joi = require('joi');

/**
 * Joi validation schemas for authentication endpoints.
 */

/**
 * POST /api/v1/auth/login
 * Validates email + password credentials.
 */
const loginSchema = Joi.object({
  email: Joi.string().email({ tlds: { allow: false } }).lowercase().trim().required().messages({
    'string.email': 'Must be a valid email address',
    'any.required': 'Email is required',
  }),
  password: Joi.string().min(1).required().messages({
    'any.required': 'Password is required',
    'string.empty': 'Password is required',
  }),
});

/**
 * POST /api/v1/auth/refresh
 * Validates the refresh token payload.
 */
const refreshSchema = Joi.object({
  refreshToken: Joi.string().required().messages({
    'any.required': 'Refresh token is required',
    'string.empty': 'Refresh token is required',
  }),
});

/**
 * POST /api/v1/auth/logout
 * Validates the refresh token payload (same shape as refresh).
 */
const logoutSchema = Joi.object({
  refreshToken: Joi.string().required().messages({
    'any.required': 'Refresh token is required',
    'string.empty': 'Refresh token is required',
  }),
});

const changePasswordSchema = Joi.object({
  currentPassword: Joi.string().min(1).required().messages({
    'any.required': 'Current password is required',
    'string.empty': 'Current password is required',
  }),
  newPassword: Joi.string().min(8).max(128).required().messages({
    'string.min': 'New password must be at least 8 characters',
    'string.max': 'New password must not exceed 128 characters',
    'any.required': 'New password is required',
    'string.empty': 'New password is required',
  }),
});

module.exports = { loginSchema, refreshSchema, logoutSchema, changePasswordSchema };
