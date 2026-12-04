/**
 * Booking Service.
 * Implements business operations, room validation, date overlap prevention,
 * financial & GST tax calculation, local image uploads, and soft deletion.
 */
const bookingModel = require('../models/bookingModel');
const bookingPaymentModel = require('../models/bookingPaymentModel');
const paymentMethodModel = require('../models/paymentMethodModel');
const roomModel = require('../models/roomModel');
const pricingService = require('./pricingService');
const {
  publishBookingDetail,
  scheduleHotelDashboard,
  publishHotelEvent,
  SOCKET_EVENTS,
} = require('../sockets/roomSocket');
const uploadService = require('./uploadService');
const auditService = require('./auditService');
const db = require('../database/knex');
const { AppError } = require('../utils/response');
const { resolveHotelId } = require('../utils/hotelScope');
const {
  HTTP_STATUS,
  ROLE_CODES,
  BOOKING_STATUSES,
  NON_BLOCKING_BOOKING_STATUSES,
  CLEANING_DURATION_MINUTES,
  AUDIT_ACTIONS,
  AUDIT_ENTITIES,
} = require('../constants');

// Stays that can still hold the room or its dates. Derived so the list cannot drift
// from BOOKING_STATUSES.
const OPEN_BOOKING_STATUSES = BOOKING_STATUSES.filter(
  (status) => !NON_BLOCKING_BOOKING_STATUSES.includes(status)
);

/**
 * Guest email is optional and not unique. Any address is accepted, including one used by a
 * staff, hotel admin or super admin login, and many bookings can share it.
 * @param {*} value
 * @returns {string|null|undefined} undefined when the field was not sent
 */
const resolveGuestEmail = (value) => {
  if (value === undefined) return undefined;
  if (value === null || String(value).trim() === '') return null;
  return String(value).trim().toLowerCase();
};

/**
 * Filter uploaded file array into image files and signature files
 * @param {Array<Object>} files
 * @returns {{ imageFiles: Array<Object>, signatureFiles: Array<Object> }}
 */
const categorizeUploadedFiles = (files) => {
  const imageFiles = [];
  const signatureFiles = [];

  if (!Array.isArray(files) || files.length === 0) {
    return { imageFiles, signatureFiles };
  }

  for (const file of files) {
    if (!file || !file.buffer) continue;
    const fieldName = (file.fieldname || '').toLowerCase();
    if (fieldName.includes('signature') || fieldName.includes('sign')) {
      signatureFiles.push(file);
    } else {
      imageFiles.push(file);
    }
  }

  return { imageFiles, signatureFiles };
};

/**
 * Accept a stay status from the client.
 * Blank input uses fallback. Create uses CHECKED_IN. The status update API requires a value.
 * @param {*} value
 * @param {{ required?: boolean, fallback?: string|null }} [options]
 * @returns {string|null}
 */
const resolveBookingStatus = (value, { required = false, fallback = 'CHECKED_IN' } = {}) => {
  if (value === undefined || value === null || String(value).trim() === '') {
    if (required) {
      throw new AppError('booking_status is required.', HTTP_STATUS.BAD_REQUEST, [
        { field: 'booking_status', message: `Must be one of: ${BOOKING_STATUSES.join(', ')}.` },
      ]);
    }
    return fallback;
  }

  const status = String(value).trim().toUpperCase();
  if (!BOOKING_STATUSES.includes(status)) {
    throw new AppError(
      `booking_status must be one of: ${BOOKING_STATUSES.join(', ')}.`,
      HTTP_STATUS.BAD_REQUEST,
      [{ field: 'booking_status', message: `Must be one of: ${BOOKING_STATUSES.join(', ')}.` }]
    );
  }

  return status;
};

/**
 * Open stays on these rooms, other than the stay being changed.
 * Pending is included so its dates stay protected, but it does not keep the room reserved.
 * @param {Array<number|string>} roomIds
 * @param {number|string} bookingId
 * @returns {Promise<Map<number, { checkedIn: boolean, confirmed: boolean }>>}
 */
const findOtherOpenStaysForRooms = async (roomIds, bookingId) => {
  const ids = [...new Set(roomIds.map((roomId) => Number(roomId)).filter((roomId) => roomId > 0))];
  const map = new Map(ids.map((roomId) => [roomId, { checkedIn: false, confirmed: false }]));
  if (!ids.length) return map;

  const window = (query) => query
    .whereNot('bookings.id', Number(bookingId))
    .whereNull('bookings.deleted_at')
    .whereNull('bookings.actual_check_out')
    .whereIn('bookings.booking_status', OPEN_BOOKING_STATUSES);

  const primary = window(db('bookings'))
    .whereIn('bookings.room_id', ids)
    .select('bookings.booking_status', 'bookings.room_id as conflict_room_id');

  const linked = window(db('bookings').innerJoin('booking_rooms', 'booking_rooms.booking_id', 'bookings.id'))
    .whereIn('booking_rooms.room_id', ids)
    .select('bookings.booking_status', 'booking_rooms.room_id as conflict_room_id');

  const rows = await primary.union(linked);
  for (const row of rows) {
    const entry = map.get(Number(row.conflict_room_id));
    if (!entry) continue;
    if (row.booking_status === 'CHECKED_IN') entry.checkedIn = true;
    if (row.booking_status === 'CONFIRMED') entry.confirmed = true;
  }
  return map;
};

/**
 * Room status to use after this stay gives the room up.
 * Returns null when this stay was not holding the room, so MAINTENANCE and BLOCKED are left alone.
 * Another checked-in guest keeps the room OCCUPIED. Another confirmed stay keeps it RESERVED.
 * @param {string} currentRoomStatus
 * @param {string} stayStatus
 * @param {{ checkedIn: boolean, confirmed: boolean }} others
 * @returns {string|null}
 */
const roomStatusAfterRelease = (currentRoomStatus, stayStatus, others) => {
  const releasingStay = stayStatus === 'CANCELLED' || stayStatus === 'NO_SHOW' || stayStatus === 'PENDING';
  if (!releasingStay) return null;

  // Pending only reserved an available room. It must not clear an occupied room.
  const thisStayHoldsRoom = stayStatus === 'PENDING'
    ? currentRoomStatus === 'RESERVED'
    : currentRoomStatus === 'RESERVED' || currentRoomStatus === 'OCCUPIED';
  if (!thisStayHoldsRoom) return null;

  if (others.checkedIn) return 'OCCUPIED';
  if (others.confirmed) return 'RESERVED';
  return 'AVAILABLE';
};

/**
 * Room ids on a booking. room_id from the API is an array.
 * @param {Object} booking
 * @returns {number[]}
 */
const roomIdsFromBooking = (booking) => {
  if (Array.isArray(booking?.room_id) && booking.room_id.length) {
    return [...new Set(booking.room_id.map(Number).filter((id) => Number.isInteger(id) && id > 0))];
  }
  if (Array.isArray(booking?.rooms) && booking.rooms.length) {
    return [...new Set(booking.rooms.map((room) => Number(room.id)).filter((id) => id > 0))];
  }
  const single = Number(booking?.room_id);
  return Number.isInteger(single) && single > 0 ? [single] : [];
};

/**
 * Read room_id from the request. Accepts an array, a JSON array string,
 * a comma-separated string, or one room id.
 * @param {*} value
 * @param {{ required?: boolean }} [options]
 * @returns {number[]|null} null when the field was omitted and is not required
 */
const parseRoomIds = (value, { required = false } = {}) => {
  if (value === undefined || value === null || value === '') {
    if (required) {
      throw new AppError('room_id is required.', HTTP_STATUS.BAD_REQUEST, [
        { field: 'room_id', message: 'room_id is required.' },
      ]);
    }
    return null;
  }

  let list = value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) {
      if (required) {
        throw new AppError('room_id is required.', HTTP_STATUS.BAD_REQUEST, [
          { field: 'room_id', message: 'room_id is required.' },
        ]);
      }
      return null;
    }
    if (trimmed.startsWith('[')) {
      try {
        list = JSON.parse(trimmed);
      } catch (_) {
        list = null;
      }
    } else {
      list = trimmed.split(',').map((part) => part.trim()).filter(Boolean);
    }
  } else if (!Array.isArray(value)) {
    list = [value];
  }

  const ids = Array.isArray(list)
    ? [...new Set(list.map((item) => Number(item)))]
    : [];
  if (!ids.length || ids.some((id) => !Number.isInteger(id) || id <= 0)) {
    throw new AppError('room_id must be an array of room ids.', HTTP_STATUS.BAD_REQUEST, [
      { field: 'room_id', message: 'room_id must be an array of room ids.' },
    ]);
  }
  return ids;
};

/**
 * Parse boolean-ish request values (true/false, 1/0, "true"/"false").
 * @param {*} value
 * @returns {boolean|null} null when omitted / unrecognized
 */
const parseBooleanFlag = (value) => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'boolean') return value;
  const normalized = String(value).trim().toLowerCase();
  if (['true', '1', 'yes'].includes(normalized)) return true;
  if (['false', '0', 'no'].includes(normalized)) return false;
  return null;
};

/**
 * Accompanying guests from create/update body.
 * Accepts guests / guest_names as a JSON string, string array, or [{ name, mobile }].
 * Completely optional; does not touch or populate primary_guest_name.
 * @param {Object} body
 * @returns {Array<{name: string, mobile: string|null}>|null} null when omitted
 */
const parseGuestNames = (body) => {
  const raw = body.guests !== undefined ? body.guests : body.guest_names;
  if (raw === undefined) return null;
  if (raw === null || raw === '') return [];

  let list = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        list = JSON.parse(trimmed);
      } catch (_) {
        throw new AppError('guests must be a JSON array of names.', HTTP_STATUS.BAD_REQUEST, [
          { field: 'guests', message: 'guests must be a JSON array of names.' },
        ]);
      }
    } else {
      list = trimmed.split(',').map((part) => part.trim()).filter(Boolean);
    }
  }

  if (!Array.isArray(list)) {
    throw new AppError('guests must be an array of guest names.', HTTP_STATUS.BAD_REQUEST, [
      { field: 'guests', message: 'guests must be an array of guest names.' },
    ]);
  }

  const guests = list.map((item) => {
    if (item && typeof item === 'object') {
      return {
        name: String(item.name || '').trim(),
        mobile: String(item.mobile || item.mobile_number || item.phone || '').trim() || null,
      };
    }
    return {
      name: String(item || '').trim(),
      mobile: null,
    };
  }).filter((guest) => Boolean(guest.name));

  if (guests.some((guest) => guest.name.length < 2 || guest.name.length > 255)) {
    throw new AppError('Each guest name must be between 2 and 255 characters.', HTTP_STATUS.BAD_REQUEST, [
      { field: 'guests', message: 'Each guest name must be between 2 and 255 characters.' },
    ]);
  }

  return guests;
};

/**
 * Move every room on this stay to match the stay status.
 * Check-in occupies each room. Checkout starts cleaning on each room.
 * @param {Object} booking
 * @param {string} status
 * @param {Date} [now]
 * @param {number[]|null} [onlyRoomIds] - When set, only these rooms are updated
 * @returns {Promise<void>}
 */
const syncRoomForBookingStatus = async (booking, status, now = new Date(), onlyRoomIds = null) => {
  const roomIds = onlyRoomIds || roomIdsFromBooking(booking);
  if (!roomIds.length) return;

  const rows = await db('rooms')
    .whereIn('id', roomIds)
    .whereNull('deleted_at')
    .select('id', 'hotel_id', 'status');
  const byId = new Map(rows.map((room) => [Number(room.id), room]));
  const owned = [];
  for (const roomId of roomIds) {
    const room = byId.get(Number(roomId));
    if (!room || Number(room.hotel_id) !== Number(booking.hotel_id)) continue;
    owned.push(room);
  }
  if (!owned.length) return;

  if (status === 'CHECKED_IN') {
    await roomModel.setRoomsState(owned.map((room) => room.id), { status: 'OCCUPIED' });
    return;
  }

  if (status === 'CHECKED_OUT') {
    await roomModel.setRoomsState(owned.map((room) => room.id), {
      status: 'CLEANING',
      cleaning_started_at: now,
      cleaning_duration_minutes: CLEANING_DURATION_MINUTES,
    });
    return;
  }

  const othersByRoom = await findOtherOpenStaysForRooms(owned.map((room) => room.id), booking.id);
  const groups = new Map();
  for (const room of owned) {
    const currentStatus = room.status || 'AVAILABLE';
    const others = othersByRoom.get(Number(room.id)) || { checkedIn: false, confirmed: false };
    let nextStatus = null;

    // Confirming must not replace a guest who is already in the room.
    if (status === 'CONFIRMED' && currentStatus === 'AVAILABLE' && !others.checkedIn) {
      nextStatus = 'RESERVED';
    } else {
      nextStatus = roomStatusAfterRelease(currentStatus, status, others);
    }
    if (!nextStatus) continue;
    if (!groups.has(nextStatus)) groups.set(nextStatus, []);
    groups.get(nextStatus).push(room.id);
  }

  await Promise.all(
    [...groups.entries()].map(([nextStatus, ids]) => roomModel.setRoomsState(ids, { status: nextStatus }))
  );
};

/**
 * A guest cannot be checked out while any amount is still due.
 * The amount is the balance left after the full bill, which this request must collect.
 * @param {number} dueAmount
 */
const assertNoDueForCheckout = (dueAmount) => {
  const due = Math.round(Number(dueAmount) * 100) / 100;
  if (due > 0) {
    const message = `Checkout cannot be completed. Please collect the total due amount of ${due.toFixed(2)} in full.`;
    throw new AppError(message, HTTP_STATUS.BAD_REQUEST, [
      { field: 'due_amount', message: due.toFixed(2) },
    ], { dueAmount: due });
  }
};

/**
 * A checkout amount from the body, or the value already stored on the booking.
 * A missing or blank field keeps the stored value. Zero is a real amount.
 * @param {*} value
 * @param {*} fallback
 * @returns {number}
 */
const readCheckoutAmount = (value, fallback) => {
  if (value === undefined || value === null || value === '') return Number(fallback) || 0;
  return Number(value);
};

/**
 * Discount for this checkout. discount_amount replaces the discount saved at booking.
 * discount is accepted as the same field. Leave both out to keep the saved discount.
 * @param {Object} body
 * @param {Object} existing
 * @returns {number}
 */
const readCheckoutDiscount = (body, existing) => {
  if (body.discount_amount !== undefined && body.discount_amount !== null && body.discount_amount !== '') {
    return Number(body.discount_amount);
  }
  if (body.discount !== undefined && body.discount !== null && body.discount !== '') {
    return Number(body.discount);
  }
  return Number(existing.discount_amount) || 0;
};

/**
 * Accept a payment method from this hotel's list. A blank value means CASH.
 * The saved name is the one stored for the hotel, so letter case matches that row.
 * @param {*} value
 * @param {number|string} hotelId
 * @returns {Promise<string>}
 */
const resolvePaymentMethod = async (value, hotelId) => {
  const requested = value === undefined || value === null || String(value).trim() === ''
    ? 'CASH'
    : String(value).trim();
  const method = await paymentMethodModel.findActiveByName(hotelId, requested);
  if (!method) {
    throw new AppError(
      'payment_method is not available for this hotel.',
      HTTP_STATUS.BAD_REQUEST,
      [{ field: 'payment_method', message: 'Choose a payment method from this hotel.' }]
    );
  }
  return method.name;
};

/**
 * Add a payment history row when the amount paid on a booking changed.
 * Money taken back (a lower paid_amount) is REFUNDED. Otherwise the row is PAID when the bill
 * is fully paid after it, and PARTIALLY_PAID while a balance is left.
 * Used by create and check-out. An update replaces the history instead of adding a row.
 * @param {Object} booking - Needs id and hotel_id
 * @param {number} amount - Signed change in paid_amount. Zero is ignored.
 * @param {Object} details
 * @param {string} details.source - BOOKING or CHECKOUT
 * @param {string} details.method - One of PAYMENT_METHODS
 * @param {string} details.bookingPaymentStatus - Booking payment_status after this change
 * @param {Object} reqUser
 * @returns {Promise<void>}
 */
const recordPayment = async (booking, amount, { source, method, bookingPaymentStatus }, reqUser) => {
  const change = Math.round(Number(amount) * 100) / 100;
  if (!change) return;

  let status = 'PARTIALLY_PAID';
  if (change < 0) status = 'REFUNDED';
  else if (bookingPaymentStatus === 'PAID') status = 'PAID';

  await bookingPaymentModel.createPayment({
    hotel_id: booking.hotel_id,
    booking_id: booking.id,
    amount: change,
    payment_method: method,
    status,
    source,
    received_by: reqUser?.id,
  });
};

/**
 * True when the client sent a value. A missing or blank field is left alone.
 * @param {*} value
 * @returns {boolean}
 */
const wasProvided = (value) => value !== undefined && value !== null && String(value).trim() !== '';

/**
 * Replace this booking's payment history with the paid amount from the update.
 * Called only when the request includes paid_amount or payment_method.
 * @param {Object} booking
 * @param {number} paidAmount
 * @param {string} method
 * @param {string} bookingPaymentStatus
 * @param {Object} reqUser
 * @returns {Promise<void>}
 */
const replaceBookingPayment = async (booking, paidAmount, method, bookingPaymentStatus, reqUser) => {
  const amount = Math.round(Number(paidAmount) * 100) / 100;
  const status = bookingPaymentStatus === 'PAID' ? 'PAID' : 'PARTIALLY_PAID';

  await bookingPaymentModel.replacePaymentsForBooking(booking.id, amount > 0 ? {
    hotel_id: booking.hotel_id,
    amount,
    payment_method: method,
    status,
    source: 'UPDATE',
    received_by: reqUser?.id,
  } : null);
};

/**
 * Push the saved booking to the hotel socket. A socket failure does not change the API result.
 * Always emits booking:updated (full detail). Optionally emits a more specific event too.
 * @param {number|string} bookingId
 * @param {{ event?: string }} [options]
 * @returns {Promise<void>}
 */
const notifyBookingUpdated = async (bookingId, { event = SOCKET_EVENTS.BOOKING_UPDATED } = {}) => {
  try {
    const booking = await bookingModel.findBookingById(bookingId, {
      includeDeleted: true,
      includeMedia: true,
    });
    if (!booking) return;
    const paymentHistory = await bookingPaymentModel.findPaymentsByBookingId(booking.id);
    const detail = { ...booking, payment_history: paymentHistory };
    publishBookingDetail(detail);
    if (event && event !== SOCKET_EVENTS.BOOKING_UPDATED) {
      publishHotelEvent(booking.hotel_id, event, {
        id: booking.id,
        booking_number: booking.booking_number,
        booking_status: booking.booking_status,
        payment_status: booking.payment_status,
        check_in_date: booking.check_in_date,
        check_out_date: booking.check_out_date,
      });
    }
    if (
      event === SOCKET_EVENTS.BOOKING_CHECKED_OUT ||
      booking.payment_status === 'PAID' ||
      booking.payment_status === 'PARTIALLY_PAID'
    ) {
      publishHotelEvent(booking.hotel_id, SOCKET_EVENTS.PAYMENT_UPDATED, {
        booking_id: booking.id,
        payment_status: booking.payment_status,
        paid_amount: booking.paid_amount,
        due_amount: booking.due_amount,
      });
    }
    publishHotelEvent(booking.hotel_id, SOCKET_EVENTS.CALENDAR_UPDATED, {
      booking_id: booking.id,
      booking_status: booking.booking_status,
    });
    scheduleHotelDashboard(booking.hotel_id);
  } catch (err) {
    console.error('[Booking] Failed to publish booking update:', err.message);
  }
};

/**
 * Save booking_status and align the room.
 * Guest details, scheduled dates, and payment amounts are not changed here.
 * @param {Object} booking
 * @param {string} status
 * @returns {Promise<void>}
 */
const applyBookingStatusEffects = async (booking, status) => {
  const now = new Date();
  const updates = { booking_status: status };

  if (status === 'CHECKED_IN' && !booking.actual_check_in) {
    updates.actual_check_in = now;
  }
  if (status === 'CHECKED_OUT' && !booking.actual_check_out) {
    updates.actual_check_out = now;
  }

  const statusChanged = booking.booking_status !== status;
  const stampsCheckIn = Object.prototype.hasOwnProperty.call(updates, 'actual_check_in');
  const stampsCheckOut = Object.prototype.hasOwnProperty.call(updates, 'actual_check_out');
  // Create already stored the status and the check-in time. Skip that second write.
  if (statusChanged || stampsCheckIn || stampsCheckOut) {
    await bookingModel.saveBookingColumns(booking.id, updates);
  }
  await syncRoomForBookingStatus(booking, status, now);
};

/**
 * Calculate financial totals, taxes (GST, CGST, SGST), and derive payment status
 * @param {Object} params
 * @returns {Object}
 */
const calculatePricing = ({
  base_amount,
  discount_amount = 0,
  extra_charges_total = 0,
  late_checkout_charge = 0,
  late_checkout_hours = 0,
  gst_rate = 18.00,
  paid_amount = 0,
  rooms = [],
  numberOfNights = 1,
  stay_base_amount = null,
}) => {
  let baseAmount = Number(base_amount);
  if (isNaN(baseAmount) || baseAmount <= 0) {
    const dateWiseTotal = Number(stay_base_amount);
    if (Number.isFinite(dateWiseTotal) && dateWiseTotal > 0) {
      // Sum of applicable nightly prices across the stay.
      baseAmount = dateWiseTotal;
    } else {
      // Fallback: flat room default × nights when no date-wise series is available.
      const nightlyTotal = rooms.reduce(
        (sum, item) => sum + (Number(item?.custom_price_per_night) || 0),
        0
      );
      baseAmount = nightlyTotal > 0 ? nightlyTotal * numberOfNights : 0;
    }
  }

  const discountAmount = Math.max(0, Number(discount_amount) || 0);
  const extraCharges = Math.max(0, Number(extra_charges_total) || 0);
  const lateCheckoutCharge = Math.max(0, Number(late_checkout_charge) || 0);
  const lateCheckoutHours = Math.max(0, Number(late_checkout_hours) || 0);

  // Room charge, extras, and the late fee are added first. Discount comes off that sum, then GST.
  const taxableAmount = Math.max(0, baseAmount + extraCharges + lateCheckoutCharge - discountAmount);

  // GST rates
  const gstRate = gst_rate !== undefined && gst_rate !== null ? Math.max(0, Number(gst_rate)) : 18.00;
  const cgstRate = Math.round((gstRate / 2) * 100) / 100;
  const sgstRate = Math.round((gstRate / 2) * 100) / 100;

  // Taxes
  const gstAmount = Math.round((taxableAmount * (gstRate / 100)) * 100) / 100;
  const cgstAmount = Math.round((gstAmount / 2) * 100) / 100;
  const sgstAmount = Math.round((gstAmount - cgstAmount) * 100) / 100;
  const taxAmount = gstAmount;

  // Total is the discounted amount plus GST. Extras and the late fee are already inside the taxable amount.
  const totalAmount = Math.round((taxableAmount + taxAmount) * 100) / 100;

  // Paid & Due
  const paidAmount = Math.max(0, Number(paid_amount) || 0);
  const dueAmount = Math.max(0, Math.round((totalAmount - paidAmount) * 100) / 100);

  // Derive payment status
  let paymentStatus = 'PENDING';
  if (totalAmount > 0 && paidAmount >= totalAmount) {
    paymentStatus = 'PAID';
  } else if (paidAmount > 0 && paidAmount < totalAmount) {
    paymentStatus = 'PARTIALLY_PAID';
  }

  return {
    base_amount: Math.round(baseAmount * 100) / 100,
    discount_amount: Math.round(discountAmount * 100) / 100,
    extra_charges_total: Math.round(extraCharges * 100) / 100,
    late_checkout_charge: Math.round(lateCheckoutCharge * 100) / 100,
    late_checkout_hours: lateCheckoutHours,
    taxable_amount: Math.round(taxableAmount * 100) / 100,
    gst_rate: gstRate,
    cgst_rate: cgstRate,
    sgst_rate: sgstRate,
    gst_amount: gstAmount,
    cgst_amount: cgstAmount,
    sgst_amount: sgstAmount,
    tax_amount: taxAmount,
    total_amount: totalAmount,
    paid_amount: Math.round(paidAmount * 100) / 100,
    due_amount: dueAmount,
    payment_status: paymentStatus,
  };
};

/**
 * Validate and verify hotel, creator, room, dates, and overlap guards
 */
const validateBookingPreconditions = async ({
  hotelId,
  roomIds,
  checkInDate,
  checkOutDate,
  excludeBookingId = null,
  reqUser = null,
}) => {
  // 1. Date chronological validity — normalize to YYYY-MM-DD (checkout exclusive).
  const inYmd = pricingService.toYmd(checkInDate);
  const outYmd = pricingService.toYmd(checkOutDate);
  const inDate = pricingService.parseYmd ? pricingService.parseYmd(inYmd) : new Date(`${inYmd}T12:00:00`);
  const outDate = pricingService.parseYmd ? pricingService.parseYmd(outYmd) : new Date(`${outYmd}T12:00:00`);

  if (!inYmd || !inDate || Number.isNaN(inDate.getTime())) {
    throw new AppError('Invalid check_in_date format.', HTTP_STATUS.BAD_REQUEST, [
      { field: 'check_in_date', message: 'check_in_date must be a valid date.' },
    ]);
  }
  if (!outYmd || !outDate || Number.isNaN(outDate.getTime())) {
    throw new AppError('Invalid check_out_date format.', HTTP_STATUS.BAD_REQUEST, [
      { field: 'check_out_date', message: 'check_out_date must be a valid date.' },
    ]);
  }

  if (outYmd <= inYmd) {
    throw new AppError(
      'Invalid booking dates: check_out_date must be strictly after check_in_date.',
      HTTP_STATUS.BAD_REQUEST,
      [{ field: 'check_out_date', message: 'check_out_date must be greater than check_in_date.' }]
    );
  }

  const diffMs = outDate.getTime() - inDate.getTime();
  const numberOfNights = Math.max(1, Math.round(diffMs / (1000 * 60 * 60 * 24)));

  // Hotel existence and every room are independent, so they are read together.
  const [hotel, roomRows] = await Promise.all([
    db('hotels').where({ id: hotelId }).whereNull('deleted_at').select('id').first(),
    db('rooms')
      .whereIn('id', roomIds)
      .whereNull('deleted_at')
      .select('id', 'hotel_id', 'room_number', 'is_active', 'custom_price_per_night'),
  ]);

  if (!hotel) {
    throw new AppError(`Hotel with ID ${hotelId} does not exist or has been deleted.`, HTTP_STATUS.BAD_REQUEST, [
      { field: 'hotel_id', message: `Hotel ID ${hotelId} not found.` },
    ]);
  }

  // RBAC cross-hotel authorization guard
  if (reqUser && reqUser.role !== ROLE_CODES.SUPER_ADMIN && reqUser.hotel_id) {
    if (Number(reqUser.hotel_id) !== Number(hotelId)) {
      throw new AppError(
        `Unauthorized: You do not have permission to manage bookings for hotel ID ${hotelId}.`,
        HTTP_STATUS.FORBIDDEN
      );
    }
  }

  const roomsById = new Map(roomRows.map((room) => [Number(room.id), room]));
  const rooms = [];
  for (const roomId of roomIds) {
    const room = roomsById.get(Number(roomId));
    if (!room) {
      throw new AppError(
        `Room ID ${roomId} not found or has been deleted.`,
        HTTP_STATUS.BAD_REQUEST,
        [{ field: 'room_id', message: `Invalid room ID: ${roomId}` }]
      );
    }

    if (Number(room.hotel_id) !== Number(hotelId)) {
      throw new AppError(
        `Room '${room.room_number}' (ID ${room.id}) belongs to hotel ID ${room.hotel_id}, not hotel ID ${hotelId}.`,
        HTTP_STATUS.BAD_REQUEST,
        [{ field: 'room_id', message: `Room ${room.id} belongs to a different hotel.` }]
      );
    }

    if (!room.is_active) {
      throw new AppError(
        `Room '${room.room_number}' (ID ${room.id}) is currently inactive and cannot be booked.`,
        HTTP_STATUS.BAD_REQUEST,
        [{ field: 'room_id', message: `Room ${room.id} is marked inactive.` }]
      );
    }

    rooms.push(room);
  }

  // One overlap read for every room. The first room in the request still wins the error.
  // Pass YYYY-MM-DD so MySQL DATE compares without timezone shift.
  const overlapRows = await bookingModel.checkRoomsOverlaps(roomIds, inYmd, outYmd, { excludeBookingId });
  const conflictsByRoom = new Map();
  for (const row of overlapRows) {
    const conflictRoomId = Number(row.conflict_room_id);
    if (!conflictsByRoom.has(conflictRoomId)) conflictsByRoom.set(conflictRoomId, []);
    const list = conflictsByRoom.get(conflictRoomId);
    if (list.some((item) => item.booking_id === row.booking_id)) continue;
    list.push({
      booking_id: row.booking_id,
      booking_number: row.booking_number,
      check_in_date: row.check_in_date,
      check_out_date: row.check_out_date,
      room_id: row.room_id,
    });
  }

  for (const room of rooms) {
    const conflicts = conflictsByRoom.get(Number(room.id)) || [];
    if (conflicts.length === 0) continue;
    const first = conflicts[0];
    const confStart = pricingService.toYmd(first.check_in_date);
    const confEnd = pricingService.toYmd(first.check_out_date);
    throw new AppError(
      `Room '${room.room_number}' is already booked from ${confStart} to ${confEnd} (Booking #${first.booking_number}). Overlapping bookings are not allowed.`,
      HTTP_STATUS.CONFLICT,
      [
        {
          field: 'room_id',
          message: `Room ${room.id} overlaps booking ${first.booking_number}`,
          conflicts,
        },
      ]
    );
  }

  return { inDate, outDate, numberOfNights, hotel, rooms };
};

/**
 * Create a new booking
 * @param {Object} body
 * @param {Array<Object>} [files=[]]
 * @param {Object} [reqUser=null]
 * @returns {Promise<{ id: number }>} Id of the affected record
 */
const createBooking = async (body, files = [], reqUser = null) => {
  // hotel_id comes from the authenticated user token. Body hotel_id is ignored.
  const hotelId = resolveHotelId(reqUser);

  const hotelRow = await db('hotels').where({ id: hotelId }).whereNull('deleted_at').first('bookings_closed', 'is_active');
  if (!hotelRow) {
    throw new AppError('Hotel not found.', HTTP_STATUS.NOT_FOUND);
  }
  if (!hotelRow.is_active) {
    throw new AppError('This hotel is inactive. New bookings cannot be created.', HTTP_STATUS.FORBIDDEN);
  }
  if (hotelRow.bookings_closed) {
    throw new AppError(
      'New bookings are temporarily closed for this hotel. Re-open bookings from Hotel Information settings.',
      HTTP_STATUS.FORBIDDEN
    );
  }

  const roomIds = parseRoomIds(body.room_id, { required: true });

  const primaryGuestName = body.primary_guest_name ? String(body.primary_guest_name).trim() : '';
  if (!primaryGuestName || primaryGuestName.length < 2 || primaryGuestName.length > 255) {
    throw new AppError('primary_guest_name must be between 2 and 255 characters.', HTTP_STATUS.BAD_REQUEST, [
      { field: 'primary_guest_name', message: 'primary_guest_name must be between 2 and 255 characters.' },
    ]);
  }
  const guestNames = parseGuestNames(body) || [];

  const mobileNumber = body.mobile_number ? String(body.mobile_number).trim() : '';
  if (!mobileNumber) {
    throw new AppError('mobile_number is required.', HTTP_STATUS.BAD_REQUEST, [
      { field: 'mobile_number', message: 'mobile_number cannot be empty.' },
    ]);
  }

  const createdBy = Number(reqUser?.id);
  if (!createdBy) {
    throw new AppError('Authentication required.', HTTP_STATUS.UNAUTHORIZED);
  }

  // Preconditions & Overlap check
  const { inDate, outDate, numberOfNights, rooms } = await validateBookingPreconditions({
    hotelId,
    roomIds,
    checkInDate: body.check_in_date,
    checkOutDate: body.check_out_date,
    reqUser,
  });

  // Date-wise nightly prices (room override → category calendar → room/type default).
  const stayPricing = await pricingService.calculateStayBaseAmount({
    roomIds,
    checkInDate: inDate,
    checkOutDate: outDate,
    hotelId,
  });
  const roomPrices = stayPricing.rooms.map((room) => ({
    room_id: room.room_id,
    room_price: room.avg_nightly_price,
  }));

  // Calculate pricing breakdown. When base_amount is omitted, sum applicable nightly prices.
  const pricing = calculatePricing({
    base_amount: body.base_amount,
    discount_amount: body.discount_amount,
    gst_rate: body.gst_rate,
    paid_amount: body.paid_amount,
    rooms,
    numberOfNights,
    stay_base_amount: stayPricing.base_amount,
  });

  // Advance booking reserves for a future date without checking the guest in.
  const isAdvanceBooking = parseBooleanFlag(body.is_advance_booking) === true;
  const bookingStatus = resolveBookingStatus(body.booking_status, {
    fallback: isAdvanceBooking ? 'CONFIRMED' : 'CHECKED_IN',
  });
  if (bookingStatus === 'CHECKED_OUT') assertNoDueForCheckout(pricing.due_amount);
  // Payment method is only required when money was collected on create.
  const paymentMethod = pricing.paid_amount > 0
    ? await resolvePaymentMethod(body.payment_method, hotelId)
    : null;

  // Guest photos and signatures arrive only as form-data files. The two folders upload together.
  const { imageFiles, signatureFiles } = categorizeUploadedFiles(files);
  const now = new Date();
  const [uploadedImages, uploadedSignatures] = await Promise.all([
    uploadService.uploadFiles(imageFiles, 'bookings/images'),
    uploadService.uploadFiles(signatureFiles, 'bookings/signatures'),
  ]);

  // Only stamp actual_check_in when the guest is actually checking in now.
  let actualCheckIn = null;
  if (bookingStatus === 'CHECKED_IN') {
    actualCheckIn = body.actual_check_in ? new Date(body.actual_check_in) : now;
  } else if (body.actual_check_in) {
    actualCheckIn = new Date(body.actual_check_in);
  }

  const partySize = Math.max(1, 1 + guestNames.length);
  const adultsCount = body.adults !== undefined
    ? Math.max(1, Number(body.adults) || 1)
    : partySize;

  const bookingData = {
    hotel_id: hotelId,
    primary_guest_name: primaryGuestName,
    guest_names: guestNames,
    mobile_number: mobileNumber,
    address: body.address ? String(body.address).trim() : null,
    room_id: roomIds[0],
    room_ids: roomIds,
    created_by: createdBy,
    check_in_date: inDate,
    check_out_date: outDate,
    actual_check_in: actualCheckIn,
    actual_check_out: body.actual_check_out
      ? new Date(body.actual_check_out)
      : (bookingStatus === 'CHECKED_OUT' ? now : null),
    number_of_nights: numberOfNights,
    adults: adultsCount,
    children: Math.max(0, Number(body.children) || 0),
    ...pricing,
    room_prices: roomPrices,
    notes: body.notes ? String(body.notes).trim() : '',
    // payment_status in the pricing fields is still derived only from the amount paid.
    booking_status: bookingStatus,
    is_advance_booking: isAdvanceBooking || bookingStatus === 'CONFIRMED',
    deleted_at: null,
  };

  const guestEmail = resolveGuestEmail(body.email);
  if (guestEmail !== undefined) bookingData.email = guestEmail;

  const newBooking = await bookingModel.createBooking(bookingData, {
    imageRecords: uploadedImages,
    signatureRecords: uploadedSignatures,
  });

  // Payment history and room status do not depend on each other.
  const followUps = [
    recordPayment(newBooking, pricing.paid_amount, {
      source: 'BOOKING',
      method: paymentMethod,
      bookingPaymentStatus: pricing.payment_status,
    }, reqUser),
  ];

  // PENDING leaves every room unchanged. Any other status moves all rooms together.
  if (newBooking.booking_status && newBooking.booking_status !== 'PENDING') {
    followUps.push(applyBookingStatusEffects(newBooking, newBooking.booking_status));
  }

  await Promise.all(followUps);

  await auditService.record({
    actor: reqUser,
    action: AUDIT_ACTIONS.CREATE,
    entityType: AUDIT_ENTITIES.BOOKING,
    entityId: newBooking.id,
    hotelId,
    description: `Booking ${newBooking.booking_number} created for ${primaryGuestName}.`,
  });

  await notifyBookingUpdated(newBooking.id, { event: SOCKET_EVENTS.BOOKING_CREATED });
  return { id: newBooking.id };
};

/**
 * List bookings with filtering, search, and pagination
 * @param {Object} query
 * @param {Object} [reqUser=null]
 * @returns {Promise<Object>}
 */
const getBookings = async (query = {}, reqUser = null) => {
  const filters = {};

  if (reqUser && reqUser.hotel_id) {
    filters.hotel_id = Number(reqUser.hotel_id);
  }

  if (query.room_id) filters.room_id = Number(query.room_id);
  if (query.booking_number) filters.booking_number = query.booking_number;
  if (query.primary_guest_name) filters.primary_guest_name = query.primary_guest_name;
  if (query.guest_name) filters.guest_name = query.guest_name;
  if (query.mobile_number) filters.mobile_number = query.mobile_number;
  if (query.payment_status) filters.payment_status = query.payment_status;
  if (query.booking_status) filters.booking_status = query.booking_status;
  if (query.check_in_from) filters.check_in_from = query.check_in_from;
  if (query.check_in_to) filters.check_in_to = query.check_in_to;
  if (query.check_out_from) filters.check_out_from = query.check_out_from;
  if (query.check_out_to) filters.check_out_to = query.check_out_to;
  if (query.search) filters.search = query.search;

  const pagination = {
    page: Number(query.page) || 1,
    limit: Number(query.limit) || 10,
  };

  return bookingModel.findBookings(filters, pagination);
};

/**
 * Get booking details by ID
 * @param {number|string} id
 * @param {Object} [reqUser=null]
 * @param {Object} [options]
 * @param {boolean} [options.includeMedia=true]
 * @returns {Promise<Object>}
 */
const getBookingById = async (id, reqUser = null, { includeMedia = true } = {}) => {
  const numericId = Number(id);
  if (!numericId || isNaN(numericId) || numericId <= 0) {
    throw new AppError('Invalid booking ID. Must be a positive integer.', HTTP_STATUS.BAD_REQUEST);
  }

  const booking = await bookingModel.findBookingById(numericId, { includeMedia });
  if (!booking) {
    throw new AppError(`Booking with ID ${id} not found.`, HTTP_STATUS.NOT_FOUND);
  }

  if (reqUser && reqUser.role !== ROLE_CODES.SUPER_ADMIN && reqUser.hotel_id) {
    if (Number(reqUser.hotel_id) !== Number(booking.hotel_id)) {
      throw new AppError(
        'Access denied: You cannot view bookings from another hotel.',
        HTTP_STATUS.FORBIDDEN
      );
    }
  }

  return booking;
};

/**
 * Booking row and room ids for a write. Photos and the hotel profile are not loaded.
 * Same id, missing-row, and hotel access errors as the detail read.
 * @param {number|string} id
 * @param {Object} [reqUser=null]
 * @returns {Promise<Object>}
 */
const getBookingForWrite = async (id, reqUser = null) => {
  const numericId = Number(id);
  if (!numericId || isNaN(numericId) || numericId <= 0) {
    throw new AppError('Invalid booking ID. Must be a positive integer.', HTTP_STATUS.BAD_REQUEST);
  }

  const booking = await bookingModel.findBookingForWrite(numericId);
  if (!booking) {
    throw new AppError(`Booking with ID ${id} not found.`, HTTP_STATUS.NOT_FOUND);
  }

  if (reqUser && reqUser.role !== ROLE_CODES.SUPER_ADMIN && reqUser.hotel_id) {
    if (Number(reqUser.hotel_id) !== Number(booking.hotel_id)) {
      throw new AppError(
        'Access denied: You cannot view bookings from another hotel.',
        HTTP_STATUS.FORBIDDEN
      );
    }
  }

  return booking;
};

/**
 * Update booking by ID
 * @param {number|string} id
 * @param {Object} body
 * @param {Array<Object>} [files=[]]
 * @param {Object} [reqUser=null]
 * @returns {Promise<{ id: number }>} Id of the affected record
 */
const updateBooking = async (id, body, files = [], reqUser = null) => {
  const existing = await getBookingForWrite(id, reqUser);
  const paidAmountProvided = wasProvided(body.paid_amount);
  const paymentMethodProvided = wasProvided(body.payment_method);
  const paymentMethod = paymentMethodProvided
    ? await resolvePaymentMethod(body.payment_method, existing.hotel_id)
    : null;

  const hotelId = existing.hotel_id;
  const inDate = body.check_in_date ? new Date(body.check_in_date) : new Date(existing.check_in_date);
  const outDate = body.check_out_date ? new Date(body.check_out_date) : new Date(existing.check_out_date);
  const previousRoomIds = roomIdsFromBooking(existing);
  const roomIds = parseRoomIds(body.room_id, { required: false }) || previousRoomIds;

  // Preconditions & Overlap check (excluding current booking)
  const { numberOfNights, rooms } = await validateBookingPreconditions({
    hotelId,
    roomIds,
    checkInDate: inDate,
    checkOutDate: outDate,
    excludeBookingId: existing.id,
    reqUser,
  });

  const datesOrRoomsChanged =
    pricingService.toYmd(inDate) !== pricingService.toYmd(existing.check_in_date) ||
    pricingService.toYmd(outDate) !== pricingService.toYmd(existing.check_out_date) ||
    roomIds.map(Number).join(',') !== previousRoomIds.map(Number).join(',');

  // Keep confirmed amounts unless the client sends a new base_amount or the stay itself changes.
  let baseAmountInput =
    body.base_amount !== undefined ? body.base_amount : existing.base_amount;
  let stayBaseAmount = null;
  let roomPrices = (existing.rooms || []).map((room) => ({
    room_id: Number(room.id),
    room_price: Number(room.room_price ?? room.custom_price_per_night) || 0,
  }));

  if (datesOrRoomsChanged && body.base_amount === undefined) {
    const stayPricing = await pricingService.calculateStayBaseAmount({
      roomIds,
      checkInDate: inDate,
      checkOutDate: outDate,
      hotelId,
    });
    baseAmountInput = null;
    stayBaseAmount = stayPricing.base_amount;
    roomPrices = stayPricing.rooms.map((room) => ({
      room_id: room.room_id,
      room_price: room.avg_nightly_price,
    }));
  } else if (body.base_amount !== undefined || datesOrRoomsChanged) {
    const stayPricing = await pricingService.calculateStayBaseAmount({
      roomIds,
      checkInDate: inDate,
      checkOutDate: outDate,
      hotelId,
    });
    stayBaseAmount = stayPricing.base_amount;
    roomPrices = stayPricing.rooms.map((room) => ({
      room_id: room.room_id,
      room_price: room.avg_nightly_price,
    }));
  }

  // Calculate pricing breakdown
  const pricing = calculatePricing({
    base_amount: baseAmountInput,
    discount_amount: body.discount_amount !== undefined ? body.discount_amount : existing.discount_amount,
    // Extra charges and the late checkout charge are set only by the checkout API. An update keeps them and taxes them with the room charge.
    extra_charges_total: existing.extra_charges_total,
    late_checkout_charge: existing.late_checkout_charge,
    late_checkout_hours: existing.late_checkout_hours,
    gst_rate: body.gst_rate !== undefined ? body.gst_rate : existing.gst_rate,
    paid_amount: paidAmountProvided ? body.paid_amount : existing.paid_amount,
    rooms,
    numberOfNights,
    stay_base_amount: stayBaseAmount,
  });

  const updatePayload = {
    room_id: roomIds[0],
    room_ids: roomIds,
    room_prices: roomPrices,
    check_in_date: inDate,
    check_out_date: outDate,
    number_of_nights: numberOfNights,
    ...pricing,
  };

  if (body.primary_guest_name !== undefined) {
    const primary = String(body.primary_guest_name || '').trim();
    if (!primary || primary.length < 2 || primary.length > 255) {
      throw new AppError('primary_guest_name must be between 2 and 255 characters.', HTTP_STATUS.BAD_REQUEST, [
        { field: 'primary_guest_name', message: 'primary_guest_name must be between 2 and 255 characters.' },
      ]);
    }
    updatePayload.primary_guest_name = primary;
  }

  const hasGuestList = body.guests !== undefined || body.guest_names !== undefined;
  if (hasGuestList) {
    const guestNames = parseGuestNames(body);
    updatePayload.guest_names = guestNames || [];
    if (body.adults === undefined) {
      updatePayload.adults = Math.max(1, 1 + (guestNames || []).length);
    }
  }
  if (body.mobile_number) updatePayload.mobile_number = String(body.mobile_number).trim();
  if (body.email !== undefined) updatePayload.email = resolveGuestEmail(body.email);
  if (body.address !== undefined) updatePayload.address = body.address ? String(body.address).trim() : null;
  if (body.actual_check_in !== undefined) {
    updatePayload.actual_check_in = body.actual_check_in ? new Date(body.actual_check_in) : null;
  }
  if (body.actual_check_out !== undefined) {
    updatePayload.actual_check_out = body.actual_check_out ? new Date(body.actual_check_out) : null;
  }
  if (body.adults !== undefined) updatePayload.adults = Math.max(1, Number(body.adults) || 1);
  if (body.children !== undefined) updatePayload.children = Math.max(0, Number(body.children) || 0);
  if (body.notes !== undefined) updatePayload.notes = body.notes ? String(body.notes).trim() : '';
  const advanceFlag = parseBooleanFlag(body.is_advance_booking);
  if (advanceFlag !== null) updatePayload.is_advance_booking = advanceFlag;

  // Guest photos and signatures arrive only as form-data files.
  const { imageFiles, signatureFiles } = categorizeUploadedFiles(files);
  const [uploadedImages, uploadedSignatures] = await Promise.all([
    uploadService.uploadFiles(imageFiles, 'bookings/images'),
    uploadService.uploadFiles(signatureFiles, 'bookings/signatures'),
  ]);

  await bookingModel.updateBooking(existing.id, updatePayload, {
    imageRecords: uploadedImages,
    signatureRecords: uploadedSignatures,
  });

  // Rooms dropped from the stay are released. Rooms added pick up the current stay status.
  const removedRoomIds = previousRoomIds.filter((roomId) => !roomIds.includes(roomId));
  const addedRoomIds = roomIds.filter((roomId) => !previousRoomIds.includes(roomId));
  const roomFollowUps = [];
  if (paidAmountProvided || paymentMethodProvided) {
    let method = paymentMethod;
    if (!method) {
      const history = await bookingPaymentModel.findPaymentsByBookingId(existing.id);
      const previous = history.find((row) => Number(row.amount) > 0 && row.payment_method);
      method = previous?.payment_method || 'CASH';
    }
    roomFollowUps.push(replaceBookingPayment(
      existing,
      pricing.paid_amount,
      method,
      pricing.payment_status,
      reqUser
    ));
  }
  if (removedRoomIds.length > 0) {
    roomFollowUps.push(syncRoomForBookingStatus(existing, 'CANCELLED', new Date(), removedRoomIds));
  }
  if (addedRoomIds.length > 0 && existing.booking_status && existing.booking_status !== 'PENDING') {
    roomFollowUps.push(syncRoomForBookingStatus(existing, existing.booking_status, new Date(), addedRoomIds));
  }
  await Promise.all(roomFollowUps);

  // room_ids is the storage form of room_id. Compare room_id as the full list, like the stored booking.
  const auditFields = { ...updatePayload, room_id: roomIds };
  delete auditFields.room_ids;

  await auditService.record({
    actor: reqUser,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: AUDIT_ENTITIES.BOOKING,
    entityId: existing.id,
    hotelId,
    description: `Booking ${existing.booking_number} updated.`,
    changes: auditService.diffChanges(existing, auditFields),
  });

  await notifyBookingUpdated(existing.id);
  return { id: existing.id };
};

/**
 * Check a guest out of a booking.
 * body.paid_amount is added to the amount already paid. It does not replace it.
 * Extra charges and the late fee are included before the discount and GST, so both are taxed.
 * Checkout is rejected when any due remains after that payment. Nothing is saved in that case.
 * Scheduled dates and nights stay as booked.
 * The stay becomes CHECKED_OUT and every room on the booking is marked CLEANING.
 * @param {number|string} id
 * @param {Object} [body={}]
 * @param {Object} [reqUser=null]
 * @returns {Promise<{ id: number }>} Id of the affected record
 */
const checkOutBooking = async (id, body = {}, reqUser = null) => {
  const hotelId = resolveHotelId(reqUser);
  const existing = await getBookingForWrite(id, reqUser);

  if (Number(existing.hotel_id) !== hotelId) {
    throw new AppError(
      'Access denied: You cannot check out a booking from another hotel.',
      HTTP_STATUS.FORBIDDEN
    );
  }

  if (existing.actual_check_out) {
    throw new AppError('This booking has already been checked out.', HTTP_STATUS.BAD_REQUEST);
  }

  const collectedNow = readCheckoutAmount(body.paid_amount, 0);
  const lateCharge = readCheckoutAmount(body.late_checkout_charge, existing.late_checkout_charge);
  const lateHours = readCheckoutAmount(body.late_checkout_hours, existing.late_checkout_hours);
  // Extra charges (minibar, laundry, ...) can be settled at checkout. The value is the full total for the stay.
  const extraCharges = readCheckoutAmount(body.extra_charges_total, existing.extra_charges_total);
  // A discount sent here replaces the one saved at booking, then the due is calculated from that bill.
  const discountAmount = readCheckoutDiscount(body, existing);

  if ([collectedNow, lateCharge, lateHours, extraCharges, discountAmount].some((value) => Number.isNaN(value) || value < 0)) {
    throw new AppError('Checkout amounts cannot be negative.', HTTP_STATUS.BAD_REQUEST);
  }

  const pricing = calculatePricing({
    base_amount: existing.base_amount,
    discount_amount: discountAmount,
    extra_charges_total: extraCharges,
    late_checkout_charge: lateCharge,
    late_checkout_hours: lateHours,
    gst_rate: existing.gst_rate,
    paid_amount: Number(existing.paid_amount) + collectedNow,
    numberOfNights: existing.number_of_nights,
  });

  const paymentMethod = await resolvePaymentMethod(body.payment_method, existing.hotel_id);

  // Due after this request's discount, extras, late fee, and GST, minus what was already paid.
  // The payment in this request is not saved unless it clears that balance.
  const dueAfterDiscount = Math.max(
    0,
    Math.round((pricing.total_amount - Number(existing.paid_amount)) * 100) / 100
  );
  if (pricing.due_amount > 0) {
    assertNoDueForCheckout(dueAfterDiscount);
  }

  const now = new Date();
  const updates = {
    ...pricing,
    actual_check_out: now,
    booking_status: 'CHECKED_OUT',
  };

  if (body.notes !== undefined && String(body.notes).trim()) {
    const note = String(body.notes).trim();
    updates.notes = existing.notes ? `${existing.notes}\n${note}` : note;
  }

  await bookingModel.saveBookingColumns(existing.id, updates);
  await Promise.all([
    recordPayment(existing, collectedNow, {
      source: 'CHECKOUT',
      method: paymentMethod,
      bookingPaymentStatus: pricing.payment_status,
    }, reqUser),
    syncRoomForBookingStatus(existing, 'CHECKED_OUT', now),
  ]);

  await auditService.record({
    actor: reqUser,
    action: AUDIT_ACTIONS.CHECK_OUT,
    entityType: AUDIT_ENTITIES.BOOKING,
    entityId: existing.id,
    hotelId,
    description: `Booking ${existing.booking_number} checked out.`,
    changes: auditService.diffChanges(existing, updates),
  });

  await notifyBookingUpdated(existing.id, { event: SOCKET_EVENTS.BOOKING_CHECKED_OUT });
  return { id: existing.id };
};

/**
 * Update only booking_status.
 * hotel_id comes from the authenticated user token.
 * Guest details, dates, and payment totals are left unchanged. Every room on the booking follows the new status.
 * @param {number|string} id
 * @param {Object} body
 * @param {Object} [reqUser=null]
 * @returns {Promise<{ id: number }>} Id of the affected record
 */
const updateBookingStatus = async (id, body = {}, reqUser = null) => {
  const hotelId = resolveHotelId(reqUser);
  const existing = await getBookingForWrite(id, reqUser);

  if (Number(existing.hotel_id) !== hotelId) {
    throw new AppError(
      'Access denied: You cannot update a booking from another hotel.',
      HTTP_STATUS.FORBIDDEN
    );
  }

  const status = resolveBookingStatus(body.booking_status, { required: true, fallback: null });
  if (status === 'CHECKED_OUT') assertNoDueForCheckout(existing.due_amount);

  await applyBookingStatusEffects(existing, status);

  await auditService.record({
    actor: reqUser,
    action: AUDIT_ACTIONS.STATUS_CHANGE,
    entityType: AUDIT_ENTITIES.BOOKING,
    entityId: existing.id,
    hotelId,
    description: `Booking ${existing.booking_number} status changed to ${status}.`,
    changes: auditService.diffChanges(existing, { booking_status: status }),
  });

  await notifyBookingUpdated(existing.id, { event: SOCKET_EVENTS.BOOKING_STATUS_CHANGED });
  return { id: existing.id };
};

/**
 * One booking with its payment history, newest payment first.
 * @param {number|string} id
 * @param {Object} [reqUser=null]
 * @returns {Promise<Object>}
 */
const getBookingDetails = async (id, reqUser = null) => {
  const booking = await getBookingById(id, reqUser);
  const paymentHistory = await bookingPaymentModel.findPaymentsByBookingId(booking.id);
  const total = Number(booking.total_amount) || 0;
  const paid = Number(booking.paid_amount) || 0;
  const advancePaymentPercent = total > 0 ? Math.round((paid / total) * 100) : 0;
  const roomPrice = Array.isArray(booking.rooms) && booking.rooms.length > 0
    ? Number(booking.rooms[0].room_price ?? booking.rooms[0].custom_price_per_night) || 0
    : (Number(booking.number_of_nights) > 0
      ? Math.round((Number(booking.base_amount) || 0) / Number(booking.number_of_nights))
      : Number(booking.base_amount) || 0);

  return {
    ...booking,
    payment_history: paymentHistory,
    advance_payment_percent: advancePaymentPercent,
    room_price: roomPrice,
    booking_source: booking.booking_source || booking.source || 'Walk-in',
  };
};

/**
 * Build month calendar cells with room status chips for the Bookings module UI.
 * @param {Object} query
 * @param {Object} reqUser
 */
const getBookingCalendar = async (query = {}, reqUser = null) => {
  const hotelId = resolveHotelId(reqUser);
  const now = new Date();
  const year = Number(query.year) || now.getFullYear();
  const month = Number(query.month) || now.getMonth() + 1;
  if (month < 1 || month > 12 || year < 2000 || year > 2100) {
    throw new AppError('Invalid year or month for booking calendar.', HTTP_STATUS.BAD_REQUEST);
  }

  const raw = await bookingModel.findCalendarMonthData(hotelId, year, month);
  const daysInMonth = new Date(year, month, 0).getDate();
  const todayStr = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');

  const toYmd = (value) => {
    if (!value) return '';
    if (typeof value === 'string') {
      // Keep calendar dates stable for ISO timestamps (avoid UTC day-shift issues).
      const m = value.match(/^(\d{4}-\d{2}-\d{2})/);
      if (m) return m[1];
      return value.slice(0, 10);
    }
    try {
      const d = value instanceof Date ? value : new Date(value);
      if (Number.isNaN(d.getTime())) return '';
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
    } catch {
      return '';
    }
  };

  const days = {};
  const day_summaries = {};
  for (let d = 1; d <= daysInMonth; d += 1) {
    const dayStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const chips = [];
    const occupiedByRoomId = new Map();

    const placeStay = (booking, { preferActive = true } = {}) => {
      const ci = toYmd(booking.check_in_date);
      const co = toYmd(booking.check_out_date);
      if (!ci || !co) return;
      // Occupied nights are half-open [check_in, check_out). Checkout day is free for the next guest.
      if (dayStr < ci || dayStr >= co) return;

      const bookingStatus = String(booking.booking_status || '').toUpperCase();
      const stillInHouse = bookingStatus === 'CHECKED_IN';
      const isHistory = bookingStatus === 'CHECKED_OUT';
      // After checkout, free the room from today forward so it can be checked in again.
      if (isHistory && dayStr >= todayStr) return;

      let status = stillInHouse ? 'OCCUPIED' : isHistory ? 'HISTORY' : 'BOOKED';
      if (!isHistory && dayStr === ci) status = 'CHECK_IN_TODAY';
      else if (stillInHouse) status = 'OCCUPIED';

      for (const room of booking.rooms || []) {
        if (!room?.id) continue;
        const key = String(room.id);
        if (preferActive && occupiedByRoomId.has(key)) continue;
        const guestName = String(booking.primary_guest_name || '').trim() || null;
        const entry = {
          room_id: room.id,
          room_number: String(room.room_number || ''),
          room_type_name: room.room_type_name || null,
          label: guestName
            ? `${room.room_number} · ${guestName}`
            : `${room.room_number} Room`,
          status,
          booking_id: booking.id,
          booking_number: booking.booking_number,
          guest_name: guestName,
          booking_status: booking.booking_status,
        };
        occupiedByRoomId.set(key, entry);
        if (!isHistory) chips.push(entry);
        else if (dayStr < todayStr) chips.push(entry);
      }
    };

    // Active stays first, then checked-out history for past dates.
    for (const booking of raw.bookings || []) placeStay(booking, { preferActive: true });
    for (const booking of raw.history_bookings || []) placeStay(booking, { preferActive: true });

    const dayRooms = [];
    let booked = 0;
    let available = 0;
    let past = 0;
    let cleaning = 0;
    let maintenance = 0;
    let checkIn = 0;
    let checkOut = 0;
    let occupied = 0;
    const isPastDay = dayStr < todayStr;

    for (const room of raw.rooms) {
      const occ = occupiedByRoomId.get(String(room.id));
      if (occ) {
        dayRooms.push(occ);
        if (occ.status === 'CHECK_IN_TODAY') checkIn += 1;
        else if (occ.status === 'CHECK_OUT_TODAY') checkOut += 1;
        else if (occ.status === 'OCCUPIED') occupied += 1;
        else if (occ.status === 'HISTORY') booked += 1;
        else booked += 1;
        continue;
      }

      const st = String(room.status || '').toUpperCase();
      let status = 'AVAILABLE';
      if (st === 'MAINTENANCE' || st === 'OUT_OF_ORDER' || st === 'BLOCKED') {
        status = 'MAINTENANCE';
      } else if (dayStr === todayStr && st === 'CLEANING') {
        status = 'CLEANING';
      } else if (isPastDay) {
        // Past dates with no stay history are closed — never mark them available.
        status = 'PAST';
      }

      const freeEntry = {
        room_id: room.id,
        room_number: String(room.room_number || ''),
        room_type_name: room.room_type_name || null,
        label: `${room.room_number} Room`,
        status,
        booking_id: null,
        booking_number: null,
        guest_name: null,
        booking_status: null,
      };
      dayRooms.push(freeEntry);

      if (status === 'CLEANING') {
        cleaning += 1;
        // Keep month/week chip lists lean: cleaning chips only for today.
        if (dayStr === todayStr) chips.push(freeEntry);
      } else if (status === 'MAINTENANCE') {
        maintenance += 1;
      } else if (status === 'PAST') {
        past += 1;
      } else {
        available += 1;
      }
    }

    days[dayStr] = chips;
    day_summaries[dayStr] = {
      date: dayStr,
      total: dayRooms.length,
      booked: booked + checkIn + checkOut + occupied,
      occupied,
      available,
      past,
      cleaning,
      maintenance,
      check_in: checkIn,
      check_out: checkOut,
      is_past: isPastDay,
      rooms: dayRooms,
    };
  }

  const bookedCount = raw.rooms.filter((r) => {
    const st = String(r.status || '').toUpperCase();
    return st === 'OCCUPIED' || st === 'RESERVED';
  }).length;
  const availableCount = raw.rooms.filter((r) => String(r.status || '').toUpperCase() === 'AVAILABLE').length;
  const cleaningCount = raw.rooms.filter((r) => String(r.status || '').toUpperCase() === 'CLEANING').length;

  const roomIds = raw.rooms.map((r) => r.id);
  const bookingIdsByRoom = await bookingModel.findCurrentBookingIdsByRoomIds(roomIds);

  return {
    year,
    month,
    start_date: raw.start_date,
    end_date: raw.end_date,
    days,
    day_summaries,
    rooms: raw.rooms.map((room) => ({
      id: room.id,
      room_number: String(room.room_number || ''),
      status: String(room.status || 'AVAILABLE').toUpperCase(),
      room_type_name: room.room_type_name || null,
      custom_price_per_night: Number(room.custom_price_per_night) || 0,
      current_booking_id: bookingIdsByRoom[room.id] ?? null,
    })),
    summary: {
      date: todayStr,
      total_rooms: raw.rooms.length,
      booked: bookedCount,
      available: availableCount,
      cleaning: cleaningCount,
    },
  };
};

/**
 * Soft delete a booking setting deleted_at
 * @param {number|string} id
 * @param {Object} [reqUser=null]
 * @returns {Promise<{ id: number }>} Id of the affected record
 */
const deleteBooking = async (id, reqUser = null) => {
  const existing = await getBookingForWrite(id, reqUser);
  // Free rooms this stay was holding before the row is hidden.
  await syncRoomForBookingStatus(existing, 'CANCELLED');
  await bookingModel.softDeleteBooking(existing.id);

  await auditService.record({
    actor: reqUser,
    action: AUDIT_ACTIONS.DELETE,
    entityType: AUDIT_ENTITIES.BOOKING,
    entityId: existing.id,
    hotelId: existing.hotel_id,
    description: `Booking ${existing.booking_number} deleted.`,
  });

  await notifyBookingUpdated(existing.id, { event: SOCKET_EVENTS.BOOKING_DELETED });
  return { id: existing.id };
};

module.exports = {
  calculatePricing,
  createBooking,
  getBookings,
  getBookingById,
  getBookingDetails,
  getBookingCalendar,
  updateBooking,
  checkOutBooking,
  updateBookingStatus,
  deleteBooking,
};
