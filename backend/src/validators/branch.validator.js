'use strict';
const Joi = require('joi');

const createBranchSchema = Joi.object({
  name: Joi.string().trim().min(2).max(120).required(),
  code: Joi.string()
    .trim()
    .uppercase()
    .pattern(/^[A-Z0-9_-]{2,15}$/)
    .required()
    .messages({
      'string.pattern.base': 'Branch code must be 2-15 letters, numbers, hyphens, or underscores',
    }),
  address: Joi.string().trim().max(300).optional().allow(''),
  phone: Joi.string().trim().max(30).optional().allow(''),
  gstNumber: Joi.string().trim().max(40).optional().allow(''),
  isActive: Joi.boolean().optional().default(true),
  // Optional initial branch admin creation
  adminName: Joi.string().trim().min(1).max(100).optional().allow(''),
  adminEmail: Joi.string().email({ tlds: { allow: false } }).lowercase().trim().optional().allow(''),
  adminPassword: Joi.string().min(8).max(128).optional().allow(''),
});

const updateBranchSchema = Joi.object({
  name: Joi.string().trim().min(2).max(120).optional(),
  code: Joi.string()
    .trim()
    .uppercase()
    .pattern(/^[A-Z0-9_-]{2,15}$/)
    .optional(),
  address: Joi.string().trim().max(300).optional().allow(''),
  phone: Joi.string().trim().max(30).optional().allow(''),
  gstNumber: Joi.string().trim().max(40).optional().allow(''),
  isActive: Joi.boolean().optional(),
}).min(1);

const listBranchesQuerySchema = Joi.object({
  isActive: Joi.boolean().optional(),
});

module.exports = { createBranchSchema, updateBranchSchema, listBranchesQuerySchema };
