/**
 * WhatsApp queue worker.
 * Sends booking confirmations and payment reminders. Permanent Cloud API rejections are not retried.
 */
const {
  sendBookingConfirmation,
  sendPaymentReminder,
  maskPhone,
} = require('../services/whatsappService');

const WHATSAPP_QUEUE_NAME = 'whatsapp_queue';

/**
 * Process one WhatsApp job.
 * @param {Object} job
 * @returns {Promise<Object|null>}
 */
const processWhatsAppJob = async (job) => {
  const type = String(job?.type || 'BOOKING_CONFIRMATION').toUpperCase();
  console.log(
    `[WhatsAppWorker] Processing ${type} for booking ${job.bookingNumber || job.bookingId} ` +
    `hotel ${job.hotelId} to ${maskPhone(job.to)}`
  );

  try {
    if (type === 'PAYMENT_REMINDER' || type === 'GUEST_MESSAGE') {
      return await sendPaymentReminder(job);
    }
    return await sendBookingConfirmation(job);
  } catch (err) {
    if (err.retryable === false) {
      console.error(`[WhatsAppWorker] Not retrying booking ${job.bookingNumber || job.bookingId}: ${err.message}`);
      return null;
    }
    throw err;
  }
};

module.exports = {
  WHATSAPP_QUEUE_NAME,
  processWhatsAppJob,
};
