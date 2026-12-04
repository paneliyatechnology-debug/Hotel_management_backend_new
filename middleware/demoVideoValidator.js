/**
 * Request validators for demo video endpoints.
 */
const { body, param } = require('express-validator');

const idParam = param('id').isInt({ min: 1 }).withMessage('id must be a positive integer.');

const createDemoVideoValidator = [
  body('title')
    .trim()
    .notEmpty()
    .withMessage('Title is required.')
    .isLength({ max: 191 })
    .withMessage('Title cannot exceed 191 characters.'),
  body('duration_minutes')
    .notEmpty()
    .withMessage('duration_minutes is required.')
    .isInt({ min: 1, max: 300 })
    .withMessage('duration_minutes must be between 1 and 300.'),
  body('youtube_url')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 500 })
    .withMessage('youtube_url cannot exceed 500 characters.'),
  body('video_url')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 500 })
    .withMessage('video_url cannot exceed 500 characters.'),
  body('thumbnail_url')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 500 })
    .withMessage('thumbnail_url cannot exceed 500 characters.'),
  body('display_order')
    .optional({ checkFalsy: true })
    .isInt({ min: 0 })
    .withMessage('display_order must be a non-negative integer.'),
  body('is_active')
    .optional()
    .custom((val) => {
      if (['true', 'false', true, false, 1, 0, '1', '0'].includes(val)) return true;
      throw new Error('is_active must be a boolean.');
    }),
];

const updateDemoVideoValidator = [
  idParam,
  body('title')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Title cannot be empty.')
    .isLength({ max: 191 })
    .withMessage('Title cannot exceed 191 characters.'),
  body('duration_minutes')
    .optional({ checkFalsy: true })
    .isInt({ min: 1, max: 300 })
    .withMessage('duration_minutes must be between 1 and 300.'),
  body('youtube_url')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 500 }),
  body('video_url')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 500 }),
  body('thumbnail_url')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 500 }),
  body('display_order')
    .optional({ checkFalsy: true })
    .isInt({ min: 0 }),
  body('is_active')
    .optional()
    .custom((val) => {
      if (['true', 'false', true, false, 1, 0, '1', '0'].includes(val)) return true;
      throw new Error('is_active must be a boolean.');
    }),
];

const getDemoVideoByIdValidator = [idParam];
const deleteDemoVideoValidator = [idParam];

module.exports = {
  createDemoVideoValidator,
  updateDemoVideoValidator,
  getDemoVideoByIdValidator,
  deleteDemoVideoValidator,
};
