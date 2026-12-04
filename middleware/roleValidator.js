/**
 * Request validators for role & permission endpoints.
 */
const { body, param } = require('express-validator');

const idParam = param('id').isInt({ min: 1 }).withMessage('id must be a positive integer.');

const createRoleValidator = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Role name is required.')
    .isLength({ max: 120 })
    .withMessage('Role name cannot exceed 120 characters.'),
  body('description').optional({ checkFalsy: true }).trim().isLength({ max: 500 }),
  body('code').optional({ checkFalsy: true }).trim().isLength({ max: 64 }),
  body('permission_ids').optional().isArray(),
  body('permission_codes').optional().isArray(),
  body('module_access').optional().isObject(),
  body('is_active').optional(),
  body('display_order').optional({ checkFalsy: true }).isInt({ min: 0 }),
];

const updateRoleValidator = [
  idParam,
  body('name').optional().trim().notEmpty().isLength({ max: 120 }),
  body('description').optional({ checkFalsy: true }).trim().isLength({ max: 500 }),
  body('permission_ids').optional().isArray(),
  body('permission_codes').optional().isArray(),
  body('module_access').optional().isObject(),
  body('is_active').optional(),
  body('display_order').optional({ checkFalsy: true }).isInt({ min: 0 }),
];

const toggleModuleValidator = [
  idParam,
  param('module')
    .trim()
    .notEmpty()
    .withMessage('module is required.')
    .isLength({ max: 64 }),
  body('enabled')
    .customSanitizer((value) => {
      if (value === true || value === 'true' || value === 1 || value === '1') return true;
      if (value === false || value === 'false' || value === 0 || value === '0') return false;
      return value;
    })
    .custom((value) => {
      if (typeof value !== 'boolean') {
        throw new Error('enabled is required.');
      }
      return true;
    }),
];

const getRoleByIdValidator = [idParam];
const deleteRoleValidator = [idParam];

module.exports = {
  createRoleValidator,
  updateRoleValidator,
  toggleModuleValidator,
  getRoleByIdValidator,
  deleteRoleValidator,
};
