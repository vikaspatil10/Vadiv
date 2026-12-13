'use strict';
const Joi = require('joi');

/**
 * Joi validation schemas for user management endpoints.
 * Requirements: 3.1, 3.3
 */

/**
 * POST /api/v1/users
 * Validates the create-user payload.
 * Fields: name, email, password, role (ObjectId string), phone (optional)
 */
const createUserSchema = Joi.object({
  name: Joi.string().trim().min(1).max(100).required().messages({
    'string.empty': 'Name is required',
    'any.required': 'Name is required',
    'string.max': 'Name must not exceed 100 characters',
  }),
  email: Joi.string().email({ tlds: { allow: false } }).lowercase().trim().required().messages({
    'string.email': 'Must be a valid email address',
    'any.required': 'Email is required',
  }),
  password: Joi.string().min(8).max(128).required().messages({
    'string.min': 'Password must be at least 8 characters',
    'string.max': 'Password must not exceed 128 characters',
    'any.required': 'Password is required',
    'string.empty': 'Password is required',
  }),
  role: Joi.string()
    .pattern(/^[a-f\d]{24}$/i)
    .required()
    .messages({
      'string.pattern.base': 'Role must be a valid ID',
      'any.required': 'Role is required',
    }),
  phone: Joi.string().trim().max(20).optional().allow('').messages({
    'string.max': 'Phone must not exceed 20 characters',
  }),
  branchId: Joi.string().pattern(/^[a-f\d]{24}$/i).optional().allow(null, ''),
});

/**
 * PUT /api/v1/users/:id
 * Validates the update-user payload.
 * All fields optional but at least one must be provided.
 */
const updateUserSchema = Joi.object({
  name: Joi.string().trim().min(1).max(100).optional().messages({
    'string.empty': 'Name cannot be empty',
    'string.max': 'Name must not exceed 100 characters',
  }),
  email: Joi.string().email({ tlds: { allow: false } }).lowercase().trim().optional().messages({
    'string.email': 'Must be a valid email address',
  }),
  phone: Joi.string().trim().max(20).optional().allow('').messages({
    'string.max': 'Phone must not exceed 20 characters',
  }),
  role: Joi.string()
    .pattern(/^[a-f\d]{24}$/i)
    .optional()
    .messages({
      'string.pattern.base': 'Role must be a valid ID',
    }),
  branchId: Joi.string().pattern(/^[a-f\d]{24}$/i).optional().allow(null, ''),
}).min(1).messages({
  'object.min': 'At least one field must be provided for update',
});

const resetUserPasswordSchema = Joi.object({
  password: Joi.string().min(8).max(128).required(),
});

const userIdParamsSchema = Joi.object({
  id: Joi.string().pattern(/^[a-f\d]{24}$/i).required(),
});

/**
 * GET /api/v1/users (query params)
 * Validates pagination and filter query parameters.
 */
const listUsersQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).optional().default(1),
  pageSize: Joi.number().integer().min(1).max(100).optional().default(20),
  role: Joi.string().trim().optional(),
  isActive: Joi.boolean().optional(),
  branchId: Joi.string().pattern(/^[a-f\d]{24}$/i).optional(),
});

module.exports = {
  createUserSchema,
  updateUserSchema,
  listUsersQuerySchema,
  resetUserPasswordSchema,
  userIdParamsSchema,
};
