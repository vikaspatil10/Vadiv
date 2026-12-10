'use strict';
const sanitizeHtml = require('sanitize-html');

/**
 * Strip all HTML tags from a string to prevent XSS in free-text fields.
 * @param {string} input
 * @returns {string}
 */
const stripHtml = (input) => {
  if (typeof input !== 'string') return input;
  return sanitizeHtml(input, { allowedTags: [], allowedAttributes: {} });
};

module.exports = { stripHtml };
