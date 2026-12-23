'use strict';
const Joi = require('joi');

const imageUrlSchema = Joi.alternatives().try(
  Joi.string().uri({ scheme: ['http', 'https'] }),
  Joi.string().pattern(/^\/uploads\/[A-Za-z0-9._-]+$/)
).optional().allow('');

const createMenuItemSchema = Joi.object({
  name: Joi.string().trim().min(1).max(200).required(),
  description: Joi.string().trim().max(1000).optional().allow(''),
  categoryId: Joi.string().pattern(/^[a-f\d]{24}$/i).required().messages({
    'string.pattern.base': 'categoryId must be a valid ObjectId',
  }),
  price: Joi.number().min(0).required(),
  foodType: Joi.string().valid('veg', 'non-veg', 'vegan').required(),
  available: Joi.boolean().optional().default(true),
  imageUrl: imageUrlSchema,
  gstRate: Joi.number().min(0).max(1).required().messages({
    'number.min': 'GST rate must be between 0 and 1',
    'number.max': 'GST rate must be between 0 and 1',
  }),
  gstType: Joi.string().valid('exclusive', 'inclusive', 'none').optional().default('inclusive'),
  parcelCharge: Joi.number().min(0).optional().default(0),
});

const updateMenuItemSchema = Joi.object({
  name: Joi.string().trim().min(1).max(200).optional(),
  description: Joi.string().trim().max(1000).optional().allow(''),
  categoryId: Joi.string().pattern(/^[a-f\d]{24}$/i).optional(),
  price: Joi.number().min(0).optional(),
  foodType: Joi.string().valid('veg', 'non-veg', 'vegan').optional(),
  available: Joi.boolean().optional(),
  imageUrl: imageUrlSchema,
  gstRate: Joi.number().min(0).max(1).optional(),
  gstType: Joi.string().valid('exclusive', 'inclusive', 'none').optional(),
  parcelCharge: Joi.number().min(0).optional(),
}).min(1);

const listMenuItemsQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).optional().default(1),
  pageSize: Joi.number().integer().min(1).max(500).optional().default(100),
  categoryId: Joi.string().pattern(/^[a-f\d]{24}$/i).optional(),
  foodType: Joi.string().valid('veg', 'non-veg', 'vegan').optional(),
  available: Joi.boolean().optional(),
  search: Joi.string().trim().allow('').optional(),
});

module.exports = { createMenuItemSchema, updateMenuItemSchema, listMenuItemsQuerySchema };
