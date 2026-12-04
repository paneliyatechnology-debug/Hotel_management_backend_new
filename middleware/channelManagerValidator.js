/**
 * Validators for Channel Manager endpoints.
 */
const { body, param } = require('express-validator');

const idParam = param('id').isInt({ min: 1 }).withMessage('id must be a positive integer.');

const addChannelValidator = [
  body('name').trim().notEmpty().withMessage('Channel name is required.').isLength({ max: 120 }),
  body('provider_key').optional({ checkFalsy: true }).trim().isLength({ max: 64 }),
  body('rate_plan').optional({ checkFalsy: true }).trim().isLength({ max: 64 }),
];

const manageChannelValidator = [
  idParam,
  body('name').optional().trim().notEmpty().isLength({ max: 120 }),
  body('status').optional({ checkFalsy: true }).isIn(['Connected', 'Disconnected', 'Error']),
  body('rate_plan').optional({ checkFalsy: true }).trim().isLength({ max: 64 }),
  body('inventory_status')
    .optional({ checkFalsy: true })
    .isIn(['Available', 'Closed', 'Limited']),
  body('is_active').optional().isBoolean(),
  body('resync').optional().isBoolean(),
];

const saveMappingsValidator = [
  body('mappings').isArray({ min: 1 }).withMessage('mappings must be a non-empty array.'),
  body('mappings.*.room_type_id').isInt({ min: 1 }),
  body('mappings.*.channel_id').isInt({ min: 1 }),
  body('mappings.*.mapped_name').trim().notEmpty().isLength({ max: 191 }),
];

const adjustRateValidator = [
  body('adjusted_rate')
    .notEmpty()
    .withMessage('adjusted_rate is required.')
    .isFloat({ min: 0 })
    .withMessage('adjusted_rate must be a non-negative number.'),
  body('room_type_id').optional({ checkFalsy: true }),
];

const closeHotelValidator = [
  body('closed').optional().isBoolean().withMessage('closed must be a boolean.'),
];

module.exports = {
  addChannelValidator,
  manageChannelValidator,
  saveMappingsValidator,
  adjustRateValidator,
  closeHotelValidator,
};
