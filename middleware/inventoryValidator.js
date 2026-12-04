/**
 * Validators for inventory endpoints.
 */
const { body, param, query } = require('express-validator');

const idParam = param('id').isInt({ min: 1 }).withMessage('id must be a positive integer.');

const listItemsValidator = [
  query('search').optional({ checkFalsy: true }).trim().isLength({ max: 120 }),
  query('category').optional({ checkFalsy: true }).trim().isLength({ max: 120 }),
  query('location').optional({ checkFalsy: true }).trim().isLength({ max: 120 }),
  query('page').optional({ checkFalsy: true }).isInt({ min: 1 }),
  query('limit').optional({ checkFalsy: true }).isInt({ min: 1, max: 50 }),
];

const createItemValidator = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Item name is required.')
    .isLength({ max: 191 }),
  body('category').optional({ checkFalsy: true }).trim().isLength({ max: 120 }),
  body('location').optional({ checkFalsy: true }).trim().isLength({ max: 120 }),
  body('quantity')
    .notEmpty()
    .withMessage('quantity is required.')
    .isInt({ min: 0 })
    .withMessage('quantity must be a non-negative integer.'),
  body('unit').optional({ checkFalsy: true }).trim().isLength({ max: 64 }),
  body('reorder_level').optional({ checkFalsy: true }).isInt({ min: 0 }),
];

const updateItemValidator = [
  idParam,
  body('name').optional().trim().notEmpty().isLength({ max: 191 }),
  body('category').optional({ checkFalsy: true }).trim().isLength({ max: 120 }),
  body('location').optional({ checkFalsy: true }).trim().isLength({ max: 120 }),
  body('quantity').optional().isInt({ min: 0 }),
  body('unit').optional({ checkFalsy: true }).trim().isLength({ max: 64 }),
  body('reorder_level').optional().isInt({ min: 0 }),
];

const createVendorValidator = [
  body('name').trim().notEmpty().withMessage('Vendor name is required.').isLength({ max: 191 }),
  body('contact').optional({ checkFalsy: true }).trim().isLength({ max: 64 }),
  body('status').optional({ checkFalsy: true }).isIn(['Active', 'Inactive']),
];

const updateVendorValidator = [
  idParam,
  body('name').optional().trim().notEmpty().isLength({ max: 191 }),
  body('contact').optional({ checkFalsy: true }).trim().isLength({ max: 64 }),
  body('status').optional({ checkFalsy: true }).isIn(['Active', 'Inactive']),
];

const createPurchaseOrderValidator = [
  body('vendor_id').optional({ checkFalsy: true }).isInt({ min: 1 }),
  body('order_date')
    .notEmpty()
    .withMessage('order_date is required.')
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .withMessage('order_date must be YYYY-MM-DD.'),
  body('amount')
    .notEmpty()
    .withMessage('amount is required.')
    .isFloat({ min: 0 })
    .withMessage('amount must be a non-negative number.'),
  body('status')
    .optional({ checkFalsy: true })
    .isIn(['Received', 'Pending', 'Ordered', 'Cancelled']),
];

const updatePurchaseOrderValidator = [
  idParam,
  body('vendor_id').optional({ checkFalsy: true }).isInt({ min: 1 }),
  body('order_date')
    .optional({ checkFalsy: true })
    .matches(/^\d{4}-\d{2}-\d{2}$/),
  body('amount').optional().isFloat({ min: 0 }),
  body('status')
    .optional({ checkFalsy: true })
    .isIn(['Received', 'Pending', 'Ordered', 'Cancelled']),
];

module.exports = {
  listItemsValidator,
  createItemValidator,
  updateItemValidator,
  getItemByIdValidator: [idParam],
  deleteItemValidator: [idParam],
  createVendorValidator,
  updateVendorValidator,
  deleteVendorValidator: [idParam],
  createPurchaseOrderValidator,
  updatePurchaseOrderValidator,
};
