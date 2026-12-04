/**
 * Physical Room Router — permission-gated (rooms.* / housekeeping.update).
 */
const express = require('express');
const roomController = require('../controllers/roomController');
const {
  createRoomValidator,
  updateRoomValidator,
  updateRoomStatusValidator,
  getRoomByIdValidator,
  deleteRoomValidator,
  getRoomsQueryValidator,
} = require('../middleware/roomValidator');
const { validate } = require('../middleware/validation');
const { uploadRoomImages } = require('../middleware/upload');
const { authenticateUser, requireHotelStaff, authorizePermission } = require('../middleware/auth');

const router = express.Router();

router.use(authenticateUser);
router.use(requireHotelStaff());

router.post(
  '/',
  authorizePermission('rooms.create'),
  uploadRoomImages,
  createRoomValidator,
  validate,
  roomController.createRoom
);

router.get(
  '/',
  authorizePermission('rooms.view'),
  getRoomsQueryValidator,
  validate,
  roomController.getRooms
);

router.get('/prices', authorizePermission('calendar.view', 'rooms.view'), roomController.getRoomPrices);

router.put('/:id/prices', authorizePermission('rooms.update'), roomController.updateRoomPrices);

router.delete('/:id/prices', authorizePermission('rooms.update'), roomController.resetRoomPrices);

router.get(
  '/:id',
  authorizePermission('rooms.view'),
  getRoomByIdValidator,
  validate,
  roomController.getRoomById
);

router.put(
  '/:id',
  authorizePermission('rooms.update'),
  uploadRoomImages,
  updateRoomValidator,
  validate,
  roomController.updateRoom
);

router.patch(
  '/:id/status',
  authorizePermission('rooms.update', 'housekeeping.update'),
  updateRoomStatusValidator,
  validate,
  roomController.updateRoomStatus
);

router.delete(
  '/:id',
  authorizePermission('rooms.delete'),
  deleteRoomValidator,
  validate,
  roomController.deleteRoom
);

module.exports = router;
