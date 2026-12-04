/**
 * Channel Manager — permission-gated (channel_manager.view).
 */
const express = require('express');
const channelManagerController = require('../controllers/channelManagerController');
const {
  addChannelValidator,
  manageChannelValidator,
  saveMappingsValidator,
  adjustRateValidator,
  closeHotelValidator,
} = require('../middleware/channelManagerValidator');
const { validate } = require('../middleware/validation');
const { authenticateUser, requireHotelStaff, authorizePermission } = require('../middleware/auth');

const router = express.Router();

router.use(authenticateUser);
router.use(requireHotelStaff());

router.get('/overview', authorizePermission('channel_manager.view'), channelManagerController.getOverview);

router.post(
  '/channels',
  authorizePermission('channel_manager.view'),
  addChannelValidator,
  validate,
  channelManagerController.addChannel
);

router.put(
  '/channels/:id',
  authorizePermission('channel_manager.view'),
  manageChannelValidator,
  validate,
  channelManagerController.manageChannel
);

router.put(
  '/room-mappings',
  authorizePermission('channel_manager.view'),
  saveMappingsValidator,
  validate,
  channelManagerController.saveRoomMappings
);

router.post(
  '/rate-adjust',
  authorizePermission('channel_manager.view'),
  adjustRateValidator,
  validate,
  channelManagerController.adjustRate
);

router.post(
  '/close-hotel',
  authorizePermission('channel_manager.view'),
  closeHotelValidator,
  validate,
  channelManagerController.closeHotel
);

module.exports = router;
