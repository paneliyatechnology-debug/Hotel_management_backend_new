/**
 * Date-wise physical room price overrides.
 */
const db = require('../database/knex');
const { toSqlDate } = require('../utils/dateRange');

const normalizeDate = (value) => toSqlDate(value);

/**
 * @param {number|string|Array<number|string>} roomIds
 * @param {string} startDate YYYY-MM-DD
 * @param {string} endDate YYYY-MM-DD
 * @param {import('knex').Knex} [client=db]
 * @returns {Promise<Array<{ id: number, hotel_id: number, room_id: number, date: string, price: number }>>}
 */
const findInRange = async (roomIds, startDate, endDate, client = db) => {
  const ids = (Array.isArray(roomIds) ? roomIds : [roomIds])
    .map((id) => Number(id))
    .filter((id) => Number.isInteger(id) && id > 0);
  if (!ids.length || !startDate || !endDate) return [];

  const rows = await client('room_daily_prices')
    .whereIn('room_id', ids)
    .whereBetween('date', [normalizeDate(startDate), normalizeDate(endDate)])
    .orderBy('date', 'asc')
    .select('id', 'hotel_id', 'room_id', 'date', 'price');

  return rows.map((row) => ({
    id: row.id,
    hotel_id: Number(row.hotel_id),
    room_id: Number(row.room_id),
    date: normalizeDate(row.date),
    price: Number(row.price) || 0,
  }));
};

/**
 * Upsert prices for one room across many dates. Does not touch rooms.custom_price_per_night.
 * @param {number|string} hotelId
 * @param {number|string} roomId
 * @param {Array<{ date: string, price: number }>} entries
 * @param {import('knex').Knex} [client=db]
 * @returns {Promise<number>}
 */
const upsertMany = async (hotelId, roomId, entries, client = db) => {
  if (!Array.isArray(entries) || entries.length === 0) return 0;
  const roomIdNum = Number(roomId);
  const hotelIdNum = Number(hotelId);
  const now = new Date();
  const dates = entries.map((entry) => normalizeDate(entry.date));

  await client('room_daily_prices')
    .where({ room_id: roomIdNum })
    .whereIn('date', dates)
    .del();

  const rows = entries.map((entry) => ({
    hotel_id: hotelIdNum,
    room_id: roomIdNum,
    date: normalizeDate(entry.date),
    price: Number(entry.price) || 0,
    created_at: now,
    updated_at: now,
  }));
  await client('room_daily_prices').insert(rows);
  return rows.length;
};

/**
 * Delete date overrides for a room in an inclusive range.
 * @param {number|string} roomId
 * @param {string} startDate
 * @param {string} endDate
 * @param {import('knex').Knex} [client=db]
 * @returns {Promise<number>}
 */
const deleteInRange = async (roomId, startDate, endDate, client = db) => {
  return client('room_daily_prices')
    .where({ room_id: Number(roomId) })
    .whereBetween('date', [normalizeDate(startDate), normalizeDate(endDate)])
    .del();
};

module.exports = {
  findInRange,
  upsertMany,
  deleteInRange,
};
