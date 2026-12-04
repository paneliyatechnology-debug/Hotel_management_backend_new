/**
 * Guest communication persistence.
 */
const db = require('../database/knex');

/**
 * @param {Object} row
 * @returns {Object}
 */
const formatRow = (row) => {
  if (!row) return null;
  return {
    id: Number(row.id),
    hotel_id: Number(row.hotel_id),
    booking_id: row.booking_id != null ? Number(row.booking_id) : null,
    booking_number: row.booking_number || null,
    guest_name: row.guest_name,
    recipient: row.recipient || null,
    channel: String(row.channel || '').toUpperCase(),
    template_type: String(row.template_type || 'CUSTOM').toUpperCase(),
    message: row.message,
    status: String(row.status || 'QUEUED').toUpperCase(),
    error_message: row.error_message || null,
    sent_at: row.sent_at || null,
    created_by: row.created_by != null ? Number(row.created_by) : null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
};

/**
 * @param {number} hotelId
 * @param {{ limit?: number, page?: number, channel?: string }} [filters]
 * @param {import('knex').Knex} [client=db]
 */
const listByHotel = async (hotelId, filters = {}, client = db) => {
  const page = Math.max(1, Number(filters.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(filters.limit) || 20));
  const offset = (page - 1) * limit;

  let query = client('guest_communications').where({ hotel_id: hotelId });
  if (filters.channel) {
    query = query.andWhere('channel', String(filters.channel).toUpperCase());
  }

  const [rows, countRow] = await Promise.all([
    query.clone().orderBy('created_at', 'desc').limit(limit).offset(offset),
    query.clone().count('id as total').first(),
  ]);

  return {
    items: rows.map(formatRow),
    total: Number(countRow?.total || 0),
    page,
    limit,
  };
};

/**
 * @param {Object} payload
 * @param {import('knex').Knex} [client=db]
 */
const create = async (payload, client = db) => {
  const [id] = await client('guest_communications').insert({
    hotel_id: payload.hotel_id,
    booking_id: payload.booking_id || null,
    booking_number: payload.booking_number || null,
    guest_name: payload.guest_name,
    recipient: payload.recipient || null,
    channel: payload.channel,
    template_type: payload.template_type || 'CUSTOM',
    message: payload.message,
    status: payload.status || 'QUEUED',
    error_message: payload.error_message || null,
    sent_at: payload.sent_at || null,
    created_by: payload.created_by || null,
  });
  return findById(id, client);
};

/**
 * @param {number} id
 * @param {import('knex').Knex} [client=db]
 */
const findById = async (id, client = db) => {
  const row = await client('guest_communications').where({ id }).first();
  return formatRow(row);
};

/**
 * @param {number} id
 * @param {Object} updates
 * @param {import('knex').Knex} [client=db]
 */
const updateById = async (id, updates, client = db) => {
  await client('guest_communications')
    .where({ id })
    .update({
      ...updates,
      updated_at: client.fn.now(),
    });
  return findById(id, client);
};

/**
 * Active / upcoming bookings for the send-message recipient picker.
 * @param {number} hotelId
 * @param {import('knex').Knex} [client=db]
 */
const listRecipientBookings = async (hotelId, client = db) => {
  const rows = await client('bookings')
    .where({ hotel_id: hotelId })
    .whereNull('deleted_at')
    .whereNotIn('booking_status', ['CANCELLED', 'NO_SHOW', 'CHECKED_OUT'])
    .orderBy('id', 'desc')
    .limit(100)
    .select(
      'id',
      'booking_number',
      'primary_guest_name',
      'mobile_number',
      'email',
      'booking_status',
      'check_in_date',
      'check_out_date'
    );

  return rows.map((row) => ({
    id: Number(row.id),
    booking_number: row.booking_number,
    guest_name: row.primary_guest_name || 'Guest',
    guest_mobile: row.mobile_number || null,
    guest_email: row.email || null,
    booking_status: row.booking_status,
    check_in_date: row.check_in_date,
    check_out_date: row.check_out_date,
    label: `${row.booking_number || `BK-${row.id}`} - ${row.primary_guest_name || 'Guest'}`,
  }));
};

module.exports = {
  formatRow,
  listByHotel,
  create,
  findById,
  updateById,
  listRecipientBookings,
};
