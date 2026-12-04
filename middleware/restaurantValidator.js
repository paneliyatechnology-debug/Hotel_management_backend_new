/**
 * Validators for restaurant menu endpoints.
 */
const { body, param, query } = require('express-validator');

const idParam = param('id').isInt({ min: 1 }).withMessage('id must be a positive integer.');

const overviewQueryValidator = [
  query('start_date')
    .optional({ checkFalsy: true })
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .withMessage('start_date must be YYYY-MM-DD.'),
  query('end_date')
    .optional({ checkFalsy: true })
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .withMessage('end_date must be YYYY-MM-DD.'),
];

const listMenuItemsValidator = [
  query('category_id')
    .optional({ checkFalsy: true })
    .isInt({ min: 1 })
    .withMessage('category_id must be a positive integer.'),
  query('search').optional({ checkFalsy: true }).trim().isLength({ max: 120 }),
];

const createMenuItemValidator = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Item name is required.')
    .isLength({ max: 191 })
    .withMessage('Item name cannot exceed 191 characters.'),
  body('category_id')
    .notEmpty()
    .withMessage('category_id is required.')
    .isInt({ min: 1 })
    .withMessage('category_id must be a positive integer.'),
  body('price')
    .notEmpty()
    .withMessage('price is required.')
    .isFloat({ min: 0 })
    .withMessage('price must be a non-negative number.'),
  body('description').optional({ checkFalsy: true }).trim().isLength({ max: 2000 }),
  body('image_url').optional({ checkFalsy: true }).trim().isLength({ max: 500 }),
];

const updateMenuItemValidator = [
  idParam,
  body('name')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Item name cannot be empty.')
    .isLength({ max: 191 }),
  body('category_id').optional().isInt({ min: 1 }).withMessage('category_id must be a positive integer.'),
  body('price').optional().isFloat({ min: 0 }).withMessage('price must be a non-negative number.'),
  body('description').optional({ checkFalsy: true }).trim().isLength({ max: 2000 }),
  body('image_url').optional({ checkFalsy: true }).trim().isLength({ max: 500 }),
];

const getMenuItemByIdValidator = [idParam];
const deleteMenuItemValidator = [idParam];

module.exports = {
  overviewQueryValidator,
  listMenuItemsValidator,
  createMenuItemValidator,
  updateMenuItemValidator,
  getMenuItemByIdValidator,
  deleteMenuItemValidator,
};
