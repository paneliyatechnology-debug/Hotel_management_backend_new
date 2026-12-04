/**
 * Guest Communication Center — permission-gated (guest_communication.view).
 */
const express = require('express');
const guestCommunicationController = require('../controllers/guestCommunicationController');
const {
  listCommunicationsValidator,
  sendCommunicationValidator,
} = require('../middleware/guestCommunicationValidator');
const { validate } = require('../middleware/validation');
const { authenticateUser, requireHotelStaff, authorizePermission } = require('../middleware/auth');

const router = express.Router();

router.use(authenticateUser);
router.use(requireHotelStaff());

router.get(
  '/',
  authorizePermission('guest_communication.view'),
  listCommunicationsValidator,
  validate,
  guestCommunicationController.listCommunications
);

router.get(
  '/recipients',
  authorizePermission('guest_communication.view'),
  guestCommunicationController.listRecipients
);

router.post(
  '/send',
  authorizePermission('guest_communication.view'),
  sendCommunicationValidator,
  validate,
  guestCommunicationController.sendCommunication
);

module.exports = router;
