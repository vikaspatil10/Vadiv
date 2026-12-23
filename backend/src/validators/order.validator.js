'use strict';
const Joi = require('joi');

const orderItemSchema = Joi.object({
  menuItemId: Joi.string().pattern(/^[a-f\d]{24}$/i).required(),
  quantity: Joi.number().integer().min(1).required(),
  specialInstructions: Joi.string().max(200).optional().allow(''),
});

const createOrderSchema = Joi.object({
  orderType: Joi.string().valid('dine_in', 'parcel').optional().default('dine_in'),
  tableId: Joi.when('orderType', {
    is: 'parcel',
    then: Joi.string().pattern(/^[a-f\d]{24}$/i).optional().allow(null, ''),
    otherwise: Joi.string().pattern(/^[a-f\d]{24}$/i).required(),
  }),
  shareTable: Joi.boolean().optional().default(false),
  shareLabel: Joi.string().trim().max(40).optional().allow(''),
  items: Joi.array().items(orderItemSchema).min(1).required(),
  idempotencyKey: Joi.string().optional(),
});

const addItemsSchema = Joi.object({
  items: Joi.array().items(orderItemSchema).min(1).required(),
});

const updateItemSchema = Joi.object({
  quantity: Joi.number().integer().min(1).required(),
});

const updateStatusSchema = Joi.object({
  status: Joi.string()
    .valid('accepted', 'preparing', 'ready', 'served', 'completed', 'cancelled')
    .required(),
  reason: Joi.string().optional().allow(''),
});

const splitOrderSchema = Joi.object({
  itemIds: Joi.array().items(Joi.string().pattern(/^[a-f\d]{24}$/i)).min(1).required(),
});

const cancelOrderSchema = Joi.object({
  reason: Joi.string().min(1).required(),
});

const ORDER_STATUS_LIST = ['pending', 'accepted', 'preparing', 'ready', 'served', 'completed', 'cancelled'];

const listOrdersQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).optional().default(1),
  pageSize: Joi.number().integer().min(1).max(180).optional().default(60),
  orderType: Joi.string().valid('dine_in', 'parcel').optional(),
  tableId: Joi.string().pattern(/^[a-f\d]{24}$/i).optional(),
  status: Joi.string().custom((value, helpers) => {
    const parts = String(value).split(',').map((s) => s.trim()).filter(Boolean);
    if (!parts.length || parts.some((p) => !ORDER_STATUS_LIST.includes(p))) {
      return helpers.error('any.only');
    }
    return parts.join(',');
  }).optional(),
  waiterId: Joi.string().pattern(/^[a-f\d]{24}$/i).optional(),
  from: Joi.string().isoDate().optional(),
  to: Joi.string().isoDate().optional(),
});

module.exports = {
  createOrderSchema,
  addItemsSchema,
  updateItemSchema,
  updateStatusSchema,
  splitOrderSchema,
  cancelOrderSchema,
  listOrdersQuerySchema,
};
