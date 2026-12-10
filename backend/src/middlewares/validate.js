'use strict';
const { ValidationError } = require('../utils/errors');

/**
 * Joi schema validation middleware factory.
 * Validates `req.body` against the provided Joi schema.
 * On failure, throws a ValidationError with a structured errors array
 * (each entry has `field`, `message`, and `code`) which the global error
 * handler maps to HTTP 422.
 *
 * Usage:
 *   router.post('/', validate(myJoiSchema), handler)
 *
 * @param {import('joi').ObjectSchema} schema - Joi schema to validate against
 * @param {'body'|'query'|'params'} [source='body'] - which part of the request to validate
 * @returns {import('express').RequestHandler}
 */
const validate = (schema, source = 'body') => (req, _res, next) => {
  const { error, value } = schema.validate(req[source], {
    abortEarly: false,   // collect all errors, not just the first
    stripUnknown: true,  // remove keys not in schema
    convert: true,       // coerce types where possible
  });

  if (error) {
    const errors = error.details.map((detail) => ({
      field: detail.path.join('.'),
      message: detail.message.replace(/['"]/g, ''),
      code: detail.type.toUpperCase().replace(/\./g, '_'),
    }));
    return next(new ValidationError('Validation failed', errors));
  }

  // Replace the request property with the validated (and stripped) value
  req[source] = value;
  next();
};

module.exports = validate;
