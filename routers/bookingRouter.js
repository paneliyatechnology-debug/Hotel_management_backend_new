/**
 * Booking Router.
 * Permission-gated: bookings.view | create | update | delete
 */
const express = require('express');
const bookingController = require('../controllers/bookingController');
const {
  createBookingValidator,
  updateBookingValidator,
  getBookingByIdValidator,
  checkOutBookingValidator,
  deleteBookingValidator,
  getBookingsQueryValidator,
  getBookingCalendarQueryValidator,
  updateBookingStatusValidator,
} = require('../middleware/bookingValidator');
const { validate } = require('../middleware/validation');
const { authenticateUser, requireHotelStaff, authorizePermission } = require('../middleware/auth');
const { uploadRoomImages } = require('../middleware/upload');

const router = express.Router();

router.use(authenticateUser);
router.use(requireHotelStaff());

router.post(
  '/',
  authorizePermission('bookings.create'),
  uploadRoomImages,
  createBookingValidator,
  validate,
  bookingController.createBooking
);

router.get(
  '/',
  authorizePermission('bookings.view'),
  getBookingsQueryValidator,
  validate,
  bookingController.getBookings
);

router.get(
  '/calendar',
  authorizePermission('bookings.view'),
  getBookingCalendarQueryValidator,
  validate,
  bookingController.getBookingCalendar
);

router.get(
  '/:id',
  authorizePermission('bookings.view'),
  getBookingByIdValidator,
  validate,
  bookingController.getBookingById
);

router.get(
  '/:id/pdf',
  authorizePermission('bookings.view'),
  getBookingByIdValidator,
  validate,
  bookingController.getBookingPdf
);

router.get(
  '/:id/bill',
  authorizePermission('bookings.view'),
  getBookingByIdValidator,
  validate,
  bookingController.getBookingBill
);

router.put(
  '/:id',
  authorizePermission('bookings.update'),
  uploadRoomImages,
  updateBookingValidator,
  validate,
  bookingController.updateBooking
);

router.post(
  '/:id/check-out',
  authorizePermission('bookings.update'),
  checkOutBookingValidator,
  validate,
  bookingController.checkOutBooking
);

router.patch(
  '/:id/status',
  authorizePermission('bookings.update'),
  updateBookingStatusValidator,
  validate,
  bookingController.updateBookingStatus
);

router.post(
  '/:id/payment-reminder',
  authorizePermission('bookings.view'),
  getBookingByIdValidator,
  validate,
  bookingController.sendPaymentReminder
);

router.delete(
  '/:id',
  authorizePermission('bookings.delete'),
  deleteBookingValidator,
  validate,
  bookingController.deleteBooking
);

module.exports = router;
