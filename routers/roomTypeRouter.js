/**
 * Room Type (Category) Router — permission-gated (rooms.*).
 */
const express = require('express');
const roomTypeController = require('../controllers/roomTypeController');
const {
  getRoomTypesQueryValidator,
  getRoomTypeByIdValidator,
  createRoomTypeValidator,
  updateRoomTypeValidator,
  deleteRoomTypeValidator,
  getRoomTypePricesQueryValidator,
  updateRoomTypePricesValidator,
  resetRoomTypePricesValidator,
} = require('../middleware/roomTypeValidator');
const { validate } = require('../middleware/validation');
const { uploadRoomImages } = require('../middleware/upload');
const { authenticateUser, requireHotelStaff, authorizePermission } = require('../middleware/auth');

const router = express.Router();

router.use(authenticateUser);
router.use(requireHotelStaff());

router.get(
  '/',
  authorizePermission('rooms.view'),
  getRoomTypesQueryValidator,
  validate,
  roomTypeController.getAllRoomTypes
);

router.get(
  '/:id/prices',
  authorizePermission('rooms.view'),
  getRoomTypePricesQueryValidator,
  validate,
  roomTypeController.getRoomTypePrices
);

router.put(
  '/:id/prices',
  authorizePermission('rooms.update'),
  updateRoomTypePricesValidator,
  validate,
  roomTypeController.updateRoomTypePrices
);

router.delete(
  '/:id/prices',
  authorizePermission('rooms.update'),
  resetRoomTypePricesValidator,
  validate,
  roomTypeController.resetRoomTypePrices
);

router.get(
  '/:id',
  authorizePermission('rooms.view'),
  getRoomTypeByIdValidator,
  validate,
  roomTypeController.getRoomTypeById
);

router.post(
  '/',
  authorizePermission('rooms.create'),
  uploadRoomImages,
  createRoomTypeValidator,
  validate,
  roomTypeController.createRoomType
);

router.put(
  '/:id',
  authorizePermission('rooms.update'),
  uploadRoomImages,
  updateRoomTypeValidator,
  validate,
  roomTypeController.updateRoomType
);

router.delete(
  '/:id',
  authorizePermission('rooms.delete'),
  deleteRoomTypeValidator,
  validate,
  roomTypeController.deleteRoomType
);

module.exports = router;
