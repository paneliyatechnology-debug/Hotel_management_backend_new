/**
 * Request validation schemas for User Management.
 * Uses consistent snake_case.
 */
const { body, param, query } = require('express-validator');
const { ROLE_CODES } = require('../constants');

const VALID_ROLES = Object.values(ROLE_CODES);

/** System role codes or hotel custom codes like CUSTOM_NIGHT_AUDITOR */
const isAssignableRoleCode = (value) => {
  const code = String(value || '').toUpperCase();
  if (VALID_ROLES.includes(code)) return true;
  return /^[A-Z][A-Z0-9_]{1,63}$/.test(code);
};

/**
 * Validation schema for POST /api/v1/users
 */
const createUserValidator = [
  body('name')
    .notEmpty()
    .withMessage('Name is required.')
    .isLength({ min: 2, max: 100 })
    .withMessage('Name must be between 2 and 100 characters.'),

  body('email')
    .notEmpty()
    .withMessage('Email address is required.')
    .isEmail()
    .withMessage('Please enter a valid email address.')
    .toLowerCase(),

  body('password')
    .optional({ checkFalsy: true })
    .isLength({ min: 6 })
    .withMessage('Password must be at least 6 characters long.'),

  body('phone')
    .notEmpty()
    .withMessage('Phone number is required.')
    .isLength({ min: 5, max: 20 })
    .withMessage('Phone number must be between 5 and 20 characters.'),

  body('role')
    .notEmpty()
    .withMessage('User role is required.')
    .toUpperCase()
    .custom((value) => {
      if (!isAssignableRoleCode(value)) {
        throw new Error('Role must be a valid system or custom role code.');
      }
      return true;
    }),

  body('hotel_id')
    .optional({ nullable: true, checkFalsy: false })
    .isInt({ min: 1 })
    .withMessage('Hotel ID must be a positive integer.'),

  body('is_active')
    .optional()
    .isBoolean()
    .withMessage('is_active must be a boolean value.'),

  body('is_disabled')
    .optional()
    .isBoolean()
    .withMessage('is_disabled must be a boolean value.'),

  body('must_change_password')
    .optional()
    .isBoolean()
    .withMessage('must_change_password must be a boolean value.'),
];

/**
 * Validation schema for PUT /api/v1/users/:id
 */
const updateUserValidator = [
  param('id')
    .notEmpty()
    .withMessage('User ID is required.')
    .isInt({ min: 1 })
    .withMessage('User ID must be a positive integer.'),

  body('name')
    .optional()
    .isLength({ min: 2, max: 100 })
    .withMessage('Name must be between 2 and 100 characters.'),

  body('email')
    .optional()
    .isEmail()
    .withMessage('Please enter a valid email address.')
    .toLowerCase(),

  body('phone')
    .optional()
    .isLength({ min: 5, max: 20 })
    .withMessage('Phone number must be between 5 and 20 characters.'),

  body('role')
    .optional()
    .toUpperCase()
    .custom((value) => {
      if (value === undefined || value === null || value === '') return true;
      if (!isAssignableRoleCode(value)) {
        throw new Error('Role must be a valid system or custom role code.');
      }
      return true;
    }),

  body('hotel_id')
    .optional({ nullable: true, checkFalsy: false })
    .isInt({ min: 1 })
    .withMessage('Hotel ID must be a positive integer.'),

  body('is_active')
    .optional()
    .isBoolean()
    .withMessage('is_active must be a boolean value.'),

  body('must_change_password')
    .optional()
    .isBoolean()
    .withMessage('must_change_password must be a boolean value.'),
];

/**
 * Validation schema for GET /api/v1/users/:id
 */
const getUserByIdValidator = [
  param('id')
    .notEmpty()
    .withMessage('User ID is required.')
    .isInt({ min: 1 })
    .withMessage('User ID must be a positive integer.'),
];

/**
 * Validation schema for DELETE /api/v1/users/:id
 */
const deleteUserValidator = [
  param('id')
    .notEmpty()
    .withMessage('User ID is required.')
    .isInt({ min: 1 })
    .withMessage('User ID must be a positive integer.'),
];

/**
 * Validation schema for GET /api/v1/users (query params)
 */
const getUsersQueryValidator = [
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer.'),

  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Limit must be an integer between 1 and 100.'),

  query('sort_by')
    .optional()
    .isIn(['id', 'name', 'email', 'role', 'is_active', 'created_at', 'updated_at', 'last_login_at'])
    .withMessage('Invalid sort_by field.'),

  query('sort_order')
    .optional()
    .isIn(['asc', 'desc', 'ASC', 'DESC'])
    .withMessage("sort_order must be 'asc' or 'desc'."),

  query('role')
    .optional()
    .toUpperCase()
    .custom((value) => {
      if (!value) return true;
      if (value === ROLE_CODES.SUPER_ADMIN || value === ROLE_CODES.HOTEL_ADMIN) {
        throw new Error('Role filter cannot be SUPER_ADMIN or HOTEL_ADMIN.');
      }
      if (!isAssignableRoleCode(value)) {
        throw new Error('Role filter must be a valid system or custom role code.');
      }
      return true;
    }),

  query('is_active')
    .optional()
    .isBoolean()
    .withMessage('is_active query filter must be a boolean.'),

  query('is_disabled')
    .optional()
    .isBoolean()
    .withMessage('is_disabled query filter must be a boolean.'),

  query('hotel_id')
    .optional()
    .isInt({ min: 1 })
    .withMessage('hotel_id filter must be a positive integer.'),

  query('search')
    .optional()
    .isString()
    .withMessage('search query must be a string.'),
];

/**
 * Validation schema for PATCH /api/v1/users/:id/account-status
 */
const updateAccountStatusValidator = [
  param('id')
    .notEmpty()
    .withMessage('User ID is required.')
    .isInt({ min: 1 })
    .withMessage('User ID must be a positive integer.'),

  body('is_active')
    .optional()
    .isBoolean()
    .withMessage('is_active must be a boolean value.'),

  body('is_disabled')
    .optional()
    .isBoolean()
    .withMessage('is_disabled must be a boolean value.'),
];

module.exports = {
  createUserValidator,
  updateUserValidator,
  updateAccountStatusValidator,
  getUserByIdValidator,
  deleteUserValidator,
  getUsersQueryValidator,
};
