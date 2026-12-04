/**
 * Effective nightly pricing for physical rooms.
 * Priority per night:
 *   1) room_daily_prices (room + date override)
 *   2) room_type_daily_prices (category calendar override)
 *   3) rooms.custom_price_per_night
 *   4) room_types.base_price
 */
const db = require('../database/knex');
const roomDailyPriceModel = require('../models/roomDailyPriceModel');
const roomTypeModel = require('../models/roomTypeModel');
const { AppError } = require('../utils/response');
const { HTTP_STATUS } = require('../constants');

const pad2 = (n) => String(n).padStart(2, '0');

const { toSqlDate } = require('../utils/dateRange');

const toYmd = (date) => {
  if (date instanceof Date) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }
  const normalized = toSqlDate(date);
  if (normalized) return normalized;
  return String(date || '').slice(0, 10);
};

const parseYmd = (ymd) => {
  const [y, m, d] = String(ymd || '').slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
};

const enumerateStayNights = (checkIn, checkOut) => {
  const start = parseYmd(toYmd(checkIn));
  const end = parseYmd(toYmd(checkOut));
  if (!start || !end || end <= start) return [];
  const nights = [];
  const cursor = new Date(start);
  while (cursor < end) {
    nights.push(toYmd(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return nights;
};

const enumerateDatesInclusive = (startYmd, endYmd) => {
  const start = parseYmd(startYmd);
  const end = parseYmd(endYmd);
  if (!start || !end || start > end) return [];
  const dates = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    dates.push(toYmd(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
};

/**
 * Load rooms with type defaults for pricing.
 * @param {Array<number|string>} roomIds
 * @param {number|string} [hotelId]
 * @param {import('knex').Knex} [client=db]
 */
const loadRoomsForPricing = async (roomIds, hotelId = null, client = db) => {
  const ids = [...new Set((roomIds || []).map(Number).filter((id) => id > 0))];
  if (!ids.length) return [];

  let query = client('rooms')
    .leftJoin('room_types', 'rooms.room_type_id', 'room_types.id')
    .whereIn('rooms.id', ids)
    .whereNull('rooms.deleted_at')
    .select(
      'rooms.id',
      'rooms.hotel_id',
      'rooms.room_number',
      'rooms.room_type_id',
      'rooms.custom_price_per_night',
      'room_types.base_price as room_type_base_price',
      'room_types.name as room_type_name'
    );

  if (hotelId) {
    query = query.andWhere('rooms.hotel_id', Number(hotelId));
  }

  const rows = await query;
  return rows.map((row) => ({
    id: Number(row.id),
    hotel_id: Number(row.hotel_id),
    room_number: row.room_number,
    room_type_id: row.room_type_id ? Number(row.room_type_id) : null,
    room_type_name: row.room_type_name || null,
    custom_price_per_night:
      row.custom_price_per_night !== null && row.custom_price_per_night !== undefined
        ? Number(row.custom_price_per_night)
        : null,
    room_type_base_price: Number(row.room_type_base_price) || 0,
  }));
};

const defaultRoomPrice = (room) => {
  const custom = Number(room?.custom_price_per_night);
  if (Number.isFinite(custom) && custom > 0) return custom;
  return Number(room?.room_type_base_price) || 0;
};

/**
 * Build effective nightly series for rooms across a stay or inclusive date range.
 * @param {Object} params
 * @param {Array<number|string>} params.roomIds
 * @param {string|Date} params.startDate
 * @param {string|Date} params.endDate
 * @param {boolean} [params.exclusiveEnd=true] stay nights [start, end)
 * @param {number|string} [params.hotelId]
 * @param {import('knex').Knex} [params.client]
 */
const getApplicableRoomPrices = async ({
  roomIds,
  startDate,
  endDate,
  exclusiveEnd = true,
  hotelId = null,
  client = db,
}) => {
  const rooms = await loadRoomsForPricing(roomIds, hotelId, client);
  if (!rooms.length) {
    throw new AppError('No valid rooms found for pricing.', HTTP_STATUS.BAD_REQUEST);
  }

  const startYmd = toYmd(startDate);
  const endYmd = toYmd(endDate);
  const dates = exclusiveEnd
    ? enumerateStayNights(startYmd, endYmd)
    : enumerateDatesInclusive(startYmd, endYmd);

  if (!dates.length) {
    return {
      start_date: startYmd,
      end_date: endYmd,
      nights: 0,
      rooms: rooms.map((room) => ({
        room_id: room.id,
        room_number: room.room_number,
        room_type_id: room.room_type_id,
        room_type_name: room.room_type_name,
        default_price: defaultRoomPrice(room),
        nights: [],
        stay_amount: 0,
        avg_nightly_price: defaultRoomPrice(room),
      })),
      total_amount: 0,
    };
  }

  const rangeStart = dates[0];
  const rangeEnd = dates[dates.length - 1];
  const typeIds = [...new Set(rooms.map((r) => r.room_type_id).filter(Boolean))];

  const [roomOverrides, typeOverrideLists] = await Promise.all([
    roomDailyPriceModel.findInRange(
      rooms.map((r) => r.id),
      rangeStart,
      rangeEnd,
      client
    ),
    Promise.all(
      typeIds.map(async (typeId) => ({
        typeId,
        rows: await roomTypeModel.findDailyPricesInRange(typeId, rangeStart, rangeEnd, client),
      }))
    ),
  ]);

  const roomOverrideMap = {};
  roomOverrides.forEach((row) => {
    roomOverrideMap[`${row.room_id}|${row.date}`] = row.price;
  });

  const typeOverrideMap = {};
  typeOverrideLists.forEach(({ typeId, rows }) => {
    rows.forEach((row) => {
      typeOverrideMap[`${typeId}|${row.price_date}`] = Number(row.price) || 0;
    });
  });

  let totalAmount = 0;
  const pricedRooms = rooms.map((room) => {
    const fallback = defaultRoomPrice(room);
    const nights = dates.map((date) => {
      const roomKey = `${room.id}|${date}`;
      if (Object.prototype.hasOwnProperty.call(roomOverrideMap, roomKey)) {
        return {
          date,
          price: Number(roomOverrideMap[roomKey]) || 0,
          source: 'ROOM_OVERRIDE',
          default_price: fallback,
        };
      }
      if (room.room_type_id) {
        const typeKey = `${room.room_type_id}|${date}`;
        if (Object.prototype.hasOwnProperty.call(typeOverrideMap, typeKey)) {
          return {
            date,
            price: Number(typeOverrideMap[typeKey]) || 0,
            source: 'TYPE_OVERRIDE',
            default_price: fallback,
          };
        }
      }
      return {
        date,
        price: fallback,
        source: Number(room.custom_price_per_night) > 0 ? 'ROOM_DEFAULT' : 'TYPE_BASE',
        default_price: fallback,
      };
    });

    const stayAmount = nights.reduce((sum, night) => sum + (Number(night.price) || 0), 0);
    totalAmount += stayAmount;
    const avg =
      nights.length > 0
        ? Math.round((stayAmount / nights.length) * 100) / 100
        : fallback;

    return {
      room_id: room.id,
      room_number: room.room_number,
      room_type_id: room.room_type_id,
      room_type_name: room.room_type_name,
      default_price: fallback,
      nights,
      stay_amount: Math.round(stayAmount * 100) / 100,
      avg_nightly_price: avg,
    };
  });

  return {
    start_date: startYmd,
    end_date: endYmd,
    nights: dates.length,
    rooms: pricedRooms,
    total_amount: Math.round(totalAmount * 100) / 100,
  };
};

/**
 * Sum of applicable nightly prices for a booking stay [checkIn, checkOut).
 */
const calculateStayBaseAmount = async ({
  roomIds,
  checkInDate,
  checkOutDate,
  hotelId = null,
  client = db,
}) => {
  const result = await getApplicableRoomPrices({
    roomIds,
    startDate: checkInDate,
    endDate: checkOutDate,
    exclusiveEnd: true,
    hotelId,
    client,
  });
  return {
    base_amount: result.total_amount,
    nights: result.nights,
    rooms: result.rooms,
  };
};

module.exports = {
  toYmd,
  parseYmd,
  enumerateStayNights,
  enumerateDatesInclusive,
  defaultRoomPrice,
  loadRoomsForPricing,
  getApplicableRoomPrices,
  calculateStayBaseAmount,
};
