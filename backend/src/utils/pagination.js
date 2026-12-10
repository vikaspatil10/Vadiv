'use strict';

/**
 * Parse and validate pagination query params
 * @param {object} query - Express req.query
 * @returns {{ page: number, pageSize: number, skip: number }}
 */
const parsePagination = (query) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const pageSize = Math.min(500, Math.max(1, parseInt(query.pageSize, 10) || 20));
  const skip = (page - 1) * pageSize;
  return { page, pageSize, skip };
};

module.exports = { parsePagination };
