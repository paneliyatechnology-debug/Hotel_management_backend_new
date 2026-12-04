/**
 * Request validation schemas for Room Categories (Room Types).
 */
const { body, param, query } = require('express-validator');

/**
 * Validation schema for GET /api/v1/room-types
 */
const getRoomTypesQueryValidator = [
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('page must be a positive integer.'),

  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('limit must be an integer between 1 and 100.'),
];

/**
 * Validation schema for GET /api/v1/room-types/:id
 */
const getRoomTypeByIdValidator = [
  param('id')
    .isInt({ min: 1 })
    .withMessage('Invalid room category ID. Must be a positive integer.'),
];

/**
 * Validation schema for POST /api/v1/room-types
 */
const createRoomTypeValidator = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Room category name is required.')
    .isLength({ max: 150 })
    .withMessage('Room category name must not exceed 150 characters.'),

  body('description')
    .optional()
    .isString()
    .withMessage('Description must be a string.'),

  body('base_price')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('base_price must be a number greater than or equal to 0.'),
];

/**
 * Validation schema for PUT /api/v1/room-types/:id
 */
const updateRoomTypeValidator = [
  param('id')
    .isInt({ min: 1 })
    .withMessage('Invalid room category ID. Must be a positive integer.'),

  body('name')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Room category name cannot be empty.')
    .isLength({ max: 150 })
    .withMessage('Room category name must not exceed 150 characters.'),

  body('description')
    .optional()
    .isString()
    .withMessage('Description must be a string.'),

  body('base_price')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('base_price must be a number greater than or equal to 0.'),
];

/**
 * Validation schema for DELETE /api/v1/room-types/:id
 */
const deleteRoomTypeValidator = [
  param('id')
    .isInt({ min: 1 })
    .withMessage('Invalid room category ID. Must be a positive integer.'),
];

const getRoomTypePricesQueryValidator = [
  param('id')
    .isInt({ min: 1 })
    .withMessage('Invalid room category ID. Must be a positive integer.'),
  query('year')
    .optional()
    .isInt({ min: 2000, max: 2100 })
    .withMessage('year must be between 2000 and 2100.'),
  query('month')
    .optional()
    .isInt({ min: 1, max: 12 })
    .withMessage('month must be between 1 and 12.'),
];

const ymdField = (field) =>
  body(field)
    .optional()
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .withMessage(`${field} must be a valid date (YYYY-MM-DD).`);

const requireStartDate = body().custom((_, { req }) => {
  if (!req.body?.start_date && !req.body?.date) {
    throw new Error('start_date is required.');
  }
  return true;
});

const updateRoomTypePricesValidator = [
  param('id')
    .isInt({ min: 1 })
    .withMessage('Invalid room category ID. Must be a positive integer.'),
  requireStartDate,
  ymdField('start_date'),
  ymdField('date'),
  body('scope')
    .optional()
    .isIn(['DATE', 'FUTURE', 'MONTH', 'date', 'future', 'month'])
    .withMessage('scope must be DATE, FUTURE, or MONTH.'),
  body('price')
    .exists()
    .withMessage('price is required.')
    .isFloat({ min: 0 })
    .withMessage('price must be a number greater than or equal to 0.'),
  body('year')
    .optional()
    .isInt({ min: 2000, max: 2100 })
    .withMessage('year must be between 2000 and 2100.'),
  body('month')
    .optional()
    .isInt({ min: 1, max: 12 })
    .withMessage('month must be between 1 and 12.'),
];

const resetRoomTypePricesValidator = [
  param('id')
    .isInt({ min: 1 })
    .withMessage('Invalid room category ID. Must be a positive integer.'),
  requireStartDate,
  ymdField('start_date'),
  ymdField('date'),
  body('scope')
    .optional()
    .isIn(['DATE', 'FUTURE', 'MONTH', 'date', 'future', 'month'])
    .withMessage('scope must be DATE, FUTURE, or MONTH.'),
  body('year')
    .optional()
    .isInt({ min: 2000, max: 2100 })
    .withMessage('year must be between 2000 and 2100.'),
  body('month')
    .optional()
    .isInt({ min: 1, max: 12 })
    .withMessage('month must be between 1 and 12.'),
];

module.exports = {
  getRoomTypesQueryValidator,
  getRoomTypeByIdValidator,
  createRoomTypeValidator,
  updateRoomTypeValidator,
  deleteRoomTypeValidator,
  getRoomTypePricesQueryValidator,
  updateRoomTypePricesValidator,
  resetRoomTypePricesValidator,
};
