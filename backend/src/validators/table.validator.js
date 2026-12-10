'use strict';
const Joi = require('joi');

/**
 * Joi validation schemas for table management endpoints.
 * Requirements: 4.4, 4.5
 */

/**
 * POST /api/v1/tables
 * Validates the create-table payload.
 * Fields: tableNumber, capacity, section (optional)
 */
const createTableSchema = Joi.object({
  tableNumber: Joi.string().trim().min(1).max(20).required().messages({
    'string.empty': 'Table number is required',
    'any.required': 'Table number is required',
    'string.max': 'Table number must not exceed 20 characters',
  }),
  capacity: Joi.number().integer().min(1).max(100).required().messages({
    'number.base': 'Capacity must be a number',
    'number.integer': 'Capacity must be an integer',
    'number.min': 'Capacity must be at least 1',
    'number.max': 'Capacity must not exceed 100',
    'any.required': 'Capacity is required',
  }),
  section: Joi.string().trim().max(100).optional().allow('').messages({
    'string.max': 'Section must not exceed 100 characters',
  }),
});

/**
 * PUT /api/v1/tables/:id
 * Validates the update-table payload.
 * All fields optional but at least one must be provided.
 */
const updateTableSchema = Joi.object({
  tableNumber: Joi.string().trim().min(1).max(20).optional().messages({
    'string.empty': 'Table number cannot be empty',
    'string.max': 'Table number must not exceed 20 characters',
  }),
  capacity: Joi.number().integer().min(1).max(100).optional().messages({
    'number.base': 'Capacity must be a number',
    'number.integer': 'Capacity must be an integer',
    'number.min': 'Capacity must be at least 1',
    'number.max': 'Capacity must not exceed 100',
  }),
  section: Joi.string().trim().max(100).optional().allow('').messages({
    'string.max': 'Section must not exceed 100 characters',
  }),
}).min(1).messages({
  'object.min': 'At least one field must be provided for update',
});

/**
 * GET /api/v1/tables (query params)
 * Validates pagination and filter query parameters.
 */
const listTablesQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).optional().default(1),
  pageSize: Joi.number().integer().min(1).max(100).optional().default(20),
  status: Joi.string()
    .valid('available', 'occupied', 'billing', 'reserved')
    .optional()
    .messages({
      'any.only': 'Status must be one of: available, occupied, billing, reserved',
    }),
  section: Joi.string().trim().optional(),
});

module.exports = { createTableSchema, updateTableSchema, listTablesQuerySchema };
