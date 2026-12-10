'use strict';
const Joi = require('joi');

/**
 * Joi validation schemas for menu category management endpoints.
 * Requirements: 5.1, 5.2
 */

/**
 * POST /api/v1/menu/categories
 * Validates the create-category payload.
 * Fields: name (required), description (optional), displayOrder (optional), isActive (optional)
 */
const createCategorySchema = Joi.object({
  name: Joi.string().trim().min(1).max(100).required().messages({
    'string.empty': 'Category name is required',
    'any.required': 'Category name is required',
    'string.max': 'Category name must not exceed 100 characters',
  }),
  description: Joi.string().trim().max(500).optional().allow('').messages({
    'string.max': 'Description must not exceed 500 characters',
  }),
  displayOrder: Joi.number().integer().min(0).optional().default(0).messages({
    'number.base': 'Display order must be a number',
    'number.integer': 'Display order must be an integer',
    'number.min': 'Display order must be 0 or greater',
  }),
  isActive: Joi.boolean().optional().default(true),
});

/**
 * PUT /api/v1/menu/categories/:id
 * Validates the update-category payload.
 * All fields optional but at least one must be provided.
 */
const updateCategorySchema = Joi.object({
  name: Joi.string().trim().min(1).max(100).optional().messages({
    'string.empty': 'Category name cannot be empty',
    'string.max': 'Category name must not exceed 100 characters',
  }),
  description: Joi.string().trim().max(500).optional().allow('').messages({
    'string.max': 'Description must not exceed 500 characters',
  }),
  displayOrder: Joi.number().integer().min(0).optional().messages({
    'number.base': 'Display order must be a number',
    'number.integer': 'Display order must be an integer',
    'number.min': 'Display order must be 0 or greater',
  }),
  isActive: Joi.boolean().optional(),
}).min(1).messages({
  'object.min': 'At least one field must be provided for update',
});

module.exports = { createCategorySchema, updateCategorySchema };
