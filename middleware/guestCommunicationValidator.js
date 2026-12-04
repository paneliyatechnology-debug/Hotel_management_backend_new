/**
 * Validators for guest communication endpoints.
 */
const { body, query } = require('express-validator');

const listCommunicationsValidator = [
  query('page').optional({ checkFalsy: true }).isInt({ min: 1 }).withMessage('page must be a positive integer.'),
  query('limit')
    .optional({ checkFalsy: true })
    .isInt({ min: 1, max: 100 })
    .withMessage('limit must be between 1 and 100.'),
  query('channel')
    .optional({ checkFalsy: true })
    .isIn(['WHATSAPP', 'EMAIL', 'SMS', 'whatsapp', 'email', 'sms'])
    .withMessage('channel must be WHATSAPP, EMAIL, or SMS.'),
];

const sendCommunicationValidator = [
  body('booking_id')
    .notEmpty()
    .withMessage('booking_id is required.')
    .isInt({ min: 1 })
    .withMessage('booking_id must be a positive integer.'),
  body('channel')
    .notEmpty()
    .withMessage('channel is required.')
    .isIn(['WHATSAPP', 'EMAIL', 'SMS', 'whatsapp', 'email', 'sms'])
    .withMessage('channel must be WHATSAPP, EMAIL, or SMS.'),
  body('template_type')
    .optional({ checkFalsy: true })
    .isIn(['WIFI', 'HOTEL_INFO', 'CHECKIN', 'CUSTOM', 'wifi', 'hotel_info', 'checkin', 'custom'])
    .withMessage('template_type is invalid.'),
  body('message')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 4000 })
    .withMessage('message cannot exceed 4000 characters.'),
];

module.exports = {
  listCommunicationsValidator,
  sendCommunicationValidator,
};
