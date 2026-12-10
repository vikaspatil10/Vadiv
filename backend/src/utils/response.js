'use strict';

/**
 * Send a successful JSON response
 * @param {import('express').Response} res
 * @param {*} data
 * @param {string} message
 * @param {object|null} meta - pagination metadata
 * @param {number} statusCode
 */
const successResponse = (res, data = null, message = 'Success', meta = null, statusCode = 200) => {
  return res.status(statusCode).json({
    success: true,
    data,
    message,
    errors: null,
    meta,
  });
};

/**
 * Send an error JSON response
 * @param {import('express').Response} res
 * @param {number} statusCode
 * @param {string} message
 * @param {Array|null} errors
 */
const errorResponse = (res, statusCode = 500, message = 'An error occurred', errors = null) => {
  return res.status(statusCode).json({
    success: false,
    data: null,
    message,
    errors,
    meta: null,
  });
};

/**
 * Send a paginated list response
 * @param {import('express').Response} res
 * @param {Array} data
 * @param {string} message
 * @param {number} page
 * @param {number} pageSize
 * @param {number} total
 */
const paginatedResponse = (res, data, message = 'Success', page, pageSize, total) => {
  return res.status(200).json({
    success: true,
    data,
    message,
    errors: null,
    meta: {
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    },
  });
};

module.exports = { successResponse, errorResponse, paginatedResponse };
