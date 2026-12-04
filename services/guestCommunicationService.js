/**
 * Guest Communication Center — send + history.
 */
const guestCommunicationModel = require('../models/guestCommunicationModel');
const bookingModel = require('../models/bookingModel');
const hotelModel = require('../models/hotelModel');
const { resolveHotelId } = require('../utils/hotelScope');
const { AppError } = require('../utils/response');
const { HTTP_STATUS } = require('../constants');
const { enqueueWhatsApp } = require('../queues/whatsappQueue');
const { enqueueEmail } = require('../queues/emailQueue');
const { publishHotelEvent, SOCKET_EVENTS } = require('../sockets/roomSocket');

const CHANNELS = new Set(['WHATSAPP', 'EMAIL', 'SMS']);
const TEMPLATES = new Set(['WIFI', 'HOTEL_INFO', 'CHECKIN', 'CUSTOM']);

/**
 * @param {Object} hotel
 * @param {Object} booking
 * @param {string} templateType
 * @returns {string}
 */
const buildTemplateMessage = (hotel, booking, templateType) => {
  const guest = booking?.primary_guest_name || 'Guest';
  const hotelName = hotel?.name || 'our hotel';
  const checkIn = booking?.check_in_date
    ? new Date(booking.check_in_date).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : 'your check-in date';
  const checkOut = booking?.check_out_date
    ? new Date(booking.check_out_date).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : 'your check-out date';
  const settings = hotel?.settings || {};
  const amenities = Array.isArray(settings.amenities)
    ? settings.amenities.join(', ')
    : 'Wi-Fi and hotel amenities';
  const wifiHint =
    Array.isArray(settings.amenities) &&
    settings.amenities.find((item) => /wifi|wi-fi/i.test(String(item)))
      ? String(settings.amenities.find((item) => /wifi|wi-fi/i.test(String(item))))
      : 'Ask the front desk for the current Wi-Fi password';

  if (templateType === 'WIFI') {
    return `Hello ${guest},\n\nWelcome to ${hotelName}.\nWi-Fi details: ${wifiHint}.\n\nHave a pleasant stay!`;
  }
  if (templateType === 'HOTEL_INFO') {
    return `Hello ${guest},\n\nHere is your hotel information for ${hotelName}.\nAmenities: ${amenities}.\nFront desk: ${hotel?.phone || hotel?.owner?.phone || 'available 24/7'}.\n\nWe look forward to hosting you.`;
  }
  if (templateType === 'CHECKIN') {
    return `Hello ${guest},\n\nYour check-in details for ${hotelName}:\nBooking: ${booking?.booking_number || 'N/A'}\nCheck-in: ${checkIn}\nCheck-out: ${checkOut}\n\nPlease carry a valid ID at arrival.`;
  }
  return `Hello ${guest},\n\nHere is an update from ${hotelName}.`;
};

/**
 * @param {Object} query
 * @param {Object} reqUser
 */
const listCommunications = async (query = {}, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  return guestCommunicationModel.listByHotel(hotelId, {
    page: query.page,
    limit: query.limit,
    channel: query.channel,
  });
};

/**
 * @param {Object} reqUser
 */
const listRecipients = async (reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const items = await guestCommunicationModel.listRecipientBookings(hotelId);
  return { items };
};

/**
 * @param {Object} body
 * @param {Object} reqUser
 */
const sendCommunication = async (body = {}, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const channel = String(body.channel || 'WHATSAPP').trim().toUpperCase();
  const templateType = String(body.template_type || 'CUSTOM').trim().toUpperCase();
  const bookingId = Number(body.booking_id);

  if (!CHANNELS.has(channel)) {
    throw new AppError('Invalid channel. Use WHATSAPP, EMAIL, or SMS.', HTTP_STATUS.BAD_REQUEST);
  }
  if (!TEMPLATES.has(templateType)) {
    throw new AppError('Invalid template_type.', HTTP_STATUS.BAD_REQUEST);
  }
  if (!bookingId || Number.isNaN(bookingId)) {
    throw new AppError('booking_id is required.', HTTP_STATUS.BAD_REQUEST);
  }

  const booking = await bookingModel.findBookingById(bookingId, { includeMedia: false });
  if (!booking || Number(booking.hotel_id) !== Number(hotelId)) {
    throw new AppError('Booking not found for this hotel.', HTTP_STATUS.NOT_FOUND);
  }

  const hotel = await hotelModel.findHotelById(hotelId);
  if (!hotel) {
    throw new AppError('Hotel not found.', HTTP_STATUS.NOT_FOUND);
  }

  let message = String(body.message || '').trim();
  if (!message) {
    message = buildTemplateMessage(hotel, booking, templateType);
  }
  if (!message) {
    throw new AppError('Message text is required.', HTTP_STATUS.BAD_REQUEST);
  }

  const guestName = booking.primary_guest_name || 'Guest';
  const mobile = booking.mobile_number || null;
  const email = booking.email || null;
  const recipient =
    channel === 'EMAIL' ? email : channel === 'SMS' || channel === 'WHATSAPP' ? mobile : null;

  if (channel === 'EMAIL' && !email) {
    throw new AppError('This booking has no guest email on file.', HTTP_STATUS.BAD_REQUEST);
  }
  if ((channel === 'WHATSAPP' || channel === 'SMS') && !mobile) {
    throw new AppError('This booking has no guest mobile number on file.', HTTP_STATUS.BAD_REQUEST);
  }

  const record = await guestCommunicationModel.create({
    hotel_id: hotelId,
    booking_id: booking.id,
    booking_number: booking.booking_number,
    guest_name: guestName,
    recipient,
    channel,
    template_type: templateType,
    message,
    status: 'QUEUED',
    created_by: reqUser?.id || null,
  });

  try {
    if (channel === 'WHATSAPP') {
      await queueWhatsApp({
        type: 'GUEST_MESSAGE',
        hotelId,
        bookingId: booking.id,
        bookingNumber: booking.booking_number,
        to: mobile,
        message,
        guestName,
      });
    } else if (channel === 'EMAIL') {
      await enqueueEmail('GUEST_MESSAGE', email, {
        guestName,
        hotelName: hotel.name,
        message,
        subject: `${hotel.name} — Guest information`,
      });
    } else {
      // SMS provider is not wired yet — record as sent for local / staging visibility.
      console.log(
        `[GuestCommunication] Simulated SMS to ${mobile} for booking ${booking.booking_number}: ${message.slice(0, 80)}`
      );
    }

    const sent = await guestCommunicationModel.updateById(record.id, {
      status: 'SENT',
      sent_at: new Date(),
      error_message: null,
    });
    publishHotelEvent(hotelId, SOCKET_EVENTS.COMMUNICATION_UPDATED, {
      id: record.id,
      booking_id: booking.id,
      channel,
      status: 'SENT',
    });
    return sent;
  } catch (err) {
    const failed = await guestCommunicationModel.updateById(record.id, {
      status: 'FAILED',
      error_message: String(err.message || 'Send failed').slice(0, 500),
    });
    publishHotelEvent(hotelId, SOCKET_EVENTS.COMMUNICATION_UPDATED, {
      id: record.id,
      booking_id: booking.id,
      channel,
      status: 'FAILED',
    });
    return failed;
  }
};

module.exports = {
  listCommunications,
  listRecipients,
  sendCommunication,
  buildTemplateMessage,
};
