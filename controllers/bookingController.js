/**
 * Booking Controller.
 * HTTP interface delegating business operations to bookingService.
 * Standardizes responses using success() helper and routes errors to next(err).
 */
const bookingService = require('../services/bookingService');
const bookingPdfService = require('../services/bookingPdfService');
const whatsappService = require('../services/whatsappService');
const { queueWhatsApp } = require('../queues/whatsappQueue');
const { success, AppError } = require('../utils/response');
const { HTTP_STATUS, MESSAGES } = require('../constants');

/**
 * POST /api/v1/bookings
 * Create a new booking with room allocations, accompanying guests, and uploaded media
 */
const createBooking = async (req, res, next) => {
  try {
    const data = await bookingService.createBooking(req.body, req.files, req.user);
    // The booking is already saved. A WhatsApp failure must not change this response.
    try {
      const confirmation = await whatsappService.buildBookingConfirmation(data.id, req.user);
      if (confirmation) await queueWhatsApp(confirmation);
    } catch (whatsappErr) {
      console.error(
        `[WhatsApp] Booking ${data.id} was saved, but the confirmation was not queued: ${whatsappErr.message}`
      );
    }
    return success(res, MESSAGES.BOOKING_CREATED_SUCCESS, data, HTTP_STATUS.CREATED);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/bookings
 * List bookings with filtering, search, and pagination
 */
const getBookings = async (req, res, next) => {
  try {
    const data = await bookingService.getBookings(req.query, req.user);
    return success(
      res,
      MESSAGES.BOOKINGS_RETRIEVED_SUCCESS,
      data,
      HTTP_STATUS.OK
    );
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/bookings/calendar
 * Month grid of room status chips for the Bookings module
 */
const getBookingCalendar = async (req, res, next) => {
  try {
    const data = await bookingService.getBookingCalendar(req.query, req.user);
    return success(
      res,
      MESSAGES.BOOKING_CALENDAR_RETRIEVED_SUCCESS,
      data,
      HTTP_STATUS.OK
    );
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/bookings/:id
 * Get full booking details and payment history by ID
 */
const getBookingById = async (req, res, next) => {
  try {
    const data = await bookingService.getBookingDetails(req.params.id, req.user);
    return success(
      res,
      MESSAGES.BOOKING_RETRIEVED_SUCCESS,
      data,
      HTTP_STATUS.OK
    );
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/bookings/:id/pdf
 * Generate the booking folio and return a URL that opens the PDF.
 */
const getBookingPdf = async (req, res, next) => {
  try {
    const proto = req.get('x-forwarded-proto') || req.protocol;
    const baseUrl = `${proto}://${req.get('host')}`;
    const data = await bookingPdfService.generateBookingPdf(req.params.id, req.user, baseUrl);
    return success(
      res,
      MESSAGES.BOOKING_PDF_GENERATED_SUCCESS,
      data,
      HTTP_STATUS.OK
    );
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/bookings/:id/bill
 * Generate the guest tax-invoice bill slip and return a URL that opens the PDF.
 */
const getBookingBill = async (req, res, next) => {
  try {
    const proto = req.get('x-forwarded-proto') || req.protocol;
    const baseUrl = `${proto}://${req.get('host')}`;
    const data = await bookingPdfService.generateBookingBillPdf(req.params.id, req.user, baseUrl);
    return success(
      res,
      MESSAGES.BOOKING_BILL_GENERATED_SUCCESS,
      data,
      HTTP_STATUS.OK
    );
  } catch (err) {
    next(err);
  }
};

/**
 * PUT /api/v1/bookings/:id
 * Update booking details, room allocations, guests, and media
 */
const updateBooking = async (req, res, next) => {
  try {
    const data = await bookingService.updateBooking(req.params.id, req.body, req.files, req.user);
    return success(res, MESSAGES.BOOKING_UPDATED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/bookings/:id/check-out
 * Check the guest out, settle optional payment, and mark the room for cleaning
 */
const checkOutBooking = async (req, res, next) => {
  try {
    const data = await bookingService.checkOutBooking(req.params.id, req.body, req.user);
    return success(res, MESSAGES.BOOKING_CHECKED_OUT_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/v1/bookings/:id/status
 * Update only the booking stay status
 */
const updateBookingStatus = async (req, res, next) => {
  try {
    const data = await bookingService.updateBookingStatus(req.params.id, req.body, req.user);
    return success(res, MESSAGES.BOOKING_STATUS_UPDATED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

/**
 * DELETE /api/v1/bookings/:id
 * Soft-delete a booking
 */
const deleteBooking = async (req, res, next) => {
  try {
    const data = await bookingService.deleteBooking(req.params.id, req.user);
    return success(res, MESSAGES.BOOKING_DELETED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/bookings/:id/payment-reminder
 * Queue a WhatsApp payment reminder for an unpaid / partially paid booking.
 */
const sendPaymentReminder = async (req, res, next) => {
  try {
    const booking = await bookingService.getBookingById(req.params.id, req.user, { includeMedia: false });
    const paymentStatus = String(booking.payment_status || '').toUpperCase();
    const dueAmount = Number(booking.due_amount || 0);

    if (dueAmount <= 0 || !['PENDING', 'PARTIALLY_PAID'].includes(paymentStatus)) {
      throw new AppError(
        'This booking has no outstanding balance to remind about.',
        HTTP_STATUS.BAD_REQUEST
      );
    }

    const reminder = await whatsappService.buildPaymentReminder(booking.id, req.user);
    if (!reminder) {
      throw new AppError(
        'Could not queue a payment reminder. Check the guest mobile number or WhatsApp configuration.',
        HTTP_STATUS.BAD_REQUEST
      );
    }

    await queueWhatsApp(reminder);

    return success(
      res,
      MESSAGES.BOOKING_PAYMENT_REMINDER_SENT_SUCCESS,
      {
        booking_id: Number(booking.id),
        booking_number: booking.booking_number || String(booking.id),
        channel: 'whatsapp',
        queued: true,
        to: reminder.to,
        due_amount: dueAmount,
        payment_status: paymentStatus,
        message: reminder.message,
      },
      HTTP_STATUS.OK
    );
  } catch (err) {
    next(err);
  }
};

module.exports = {
  createBooking,
  getBookings,
  getBookingCalendar,
  getBookingById,
  getBookingPdf,
  getBookingBill,
  updateBooking,
  checkOutBooking,
  updateBookingStatus,
  deleteBooking,
  sendPaymentReminder,
};
