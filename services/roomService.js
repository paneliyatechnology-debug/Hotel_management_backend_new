/**
 * Physical Room Service.
 * Implements business operations, verification of hotel and room types,
 * composite uniqueness per hotel and floor, local image uploads, and soft deletion.
 */
const roomModel = require('../models/roomModel');
const hotelModel = require('../models/hotelModel');
const uploadService = require('./uploadService');
const auditService = require('./auditService');
const { AppError } = require('../utils/response');
const { resolveHotelId } = require('../utils/hotelScope');
const { extractImageFiles } = require('../utils/files');
const { parseRoomBeds } = require('../utils/roomBeds');
const {
  HTTP_STATUS,
  ROOM_STATUSES,
  CLEANING_DURATION_MINUTES,
  AUDIT_ACTIONS,
  AUDIT_ENTITIES,
} = require('../constants');

/**
 * Check that the hotel's subscription plan allows one more room.
 * Plan active/expired access is enforced by assertHotelActive on every request (PLAN_INACTIVE / PLAN_EXPIRED). This check only
 * enforces the plan's max_rooms. A hotel with no plan has no limit.
 * @param {number} hotelId
 * @returns {Promise<void>}
 */
const assertPlanAllowsNewRoom = async (hotelId) => {
  const subscription = await hotelModel.findHotelSubscription(hotelId);
  if (!subscription || !subscription.subscription_plan_id) return;

  const maxRooms = Number(subscription.plan_max_rooms);
  if (!(maxRooms > 0)) return;

  const roomCount = await roomModel.countRoomsByHotel(hotelId);
  if (roomCount >= maxRooms) {
    const planName = subscription.plan_name || 'current';
    throw new AppError(
      `Your ${planName} plan allows up to ${maxRooms} rooms and this hotel already has ${roomCount}. Please upgrade your plan to add more rooms.`,
      HTTP_STATUS.FORBIDDEN
    );
  }
};

/**
 * Create a new physical room
 * @param {Object} body
 * @param {Array<Object>} [files=[]]
 * @param {Object} [reqUser=null]
 * @returns {Promise<{ id: number }>} Id of the affected record
 */
const createRoom = async (body, files = [], reqUser = null) => {
  // hotel_id comes from the authenticated user token. Body hotel_id is ignored.
  const hotelId = resolveHotelId(reqUser);

  const roomTypeId = Number(body.room_type_id);
  if (!roomTypeId || isNaN(roomTypeId) || roomTypeId <= 0) {
    throw new AppError('A valid room_type_id is required.', HTTP_STATUS.BAD_REQUEST, [
      { field: 'room_type_id', message: 'room_type_id must be a positive integer.' },
    ]);
  }

  const roomNumber = body.room_number ? String(body.room_number).trim() : '';
  if (!roomNumber) {
    throw new AppError('Room number (room_number) is required.', HTTP_STATUS.BAD_REQUEST, [
      { field: 'room_number', message: 'room_number cannot be empty.' },
    ]);
  }

  const floor = body.floor !== undefined ? Number(body.floor) : 1;
  if (isNaN(floor)) {
    throw new AppError('Floor must be a valid integer.', HTTP_STATUS.BAD_REQUEST, [
      { field: 'floor', message: 'Floor must be a valid integer.' },
    ]);
  }

  // 1. Verify hotel and room type existence and relationship
  const verifyResult = await roomModel.verifyHotelAndRoomType(hotelId, roomTypeId);
  if (!verifyResult.valid) {
    throw new AppError(verifyResult.error, HTTP_STATUS.BAD_REQUEST);
  }

  // 2. The subscription plan must allow one more room.
  await assertPlanAllowsNewRoom(hotelId);

  // 3. Room numbers are unique per hotel and floor. Soft-deleted rooms are ignored.
  // The same room number is allowed in a different hotel.
  const duplicate = await roomModel.findRoomByHotelFloorAndNumber(hotelId, floor, roomNumber);
  if (duplicate) {
    throw new AppError(
      `Room number '${roomNumber}' already exists on floor ${floor} for this hotel.`,
      HTTP_STATUS.CONFLICT
    );
  }

  // 4. Save uploaded images under uploads/rooms
  const imageFiles = extractImageFiles(files);
  let imageRecords = [];
  if (imageFiles.length > 0) {
    try {
      imageRecords = await uploadService.uploadFiles(imageFiles, 'rooms');
    } catch (s3Error) {
      throw new AppError(
        `Failed to upload room images: ${s3Error.message}`,
        HTTP_STATUS.INTERNAL_SERVER_ERROR
      );
    }
  }

  // 5. Parse amenities
  let amenities = [];
  if (body.amenities) {
    if (Array.isArray(body.amenities)) {
      amenities = body.amenities;
    } else if (typeof body.amenities === 'string') {
      try {
        amenities = JSON.parse(body.amenities);
      } catch (_) {
        amenities = body.amenities.split(',').map((s) => s.trim()).filter(Boolean);
      }
    }
  }

  // 6. Create room in database
  const newRoom = await roomModel.createRoom(
    {
      hotel_id: hotelId,
      room_number: roomNumber,
      room_type_id: roomTypeId,
      floor,
      beds: parseRoomBeds(body.beds),
      custom_price_per_night:
        body.custom_price_per_night !== undefined && body.custom_price_per_night !== ''
          ? Number(body.custom_price_per_night)
          : null,
      notes: body.notes ? String(body.notes).trim() : '',
      key_code: body.key_code ? String(body.key_code).trim() : null,
      amenities,
      cleaning_started_at: body.cleaning_started_at ? new Date(body.cleaning_started_at) : null,
      cleaning_duration_minutes:
        body.cleaning_duration_minutes !== undefined ? Number(body.cleaning_duration_minutes) : 15,
      is_active: body.is_active !== undefined ? Boolean(body.is_active) : true,
    },
    imageRecords
  );

  await auditService.record({
    actor: reqUser,
    action: AUDIT_ACTIONS.CREATE,
    entityType: AUDIT_ENTITIES.ROOM,
    entityId: newRoom.id,
    hotelId,
    description: `Room ${roomNumber} created on floor ${floor}.`,
  });

  return { id: newRoom.id };
};

/**
 * List physical rooms with pagination and filters
 * @param {Object} query
 * @param {Object} [reqUser=null]
 * @returns {Promise<{ rooms: Object[], total: number, page: number, limit: number, totalPages: number }>}
 */
/**
 * Compact hotel GST / tax fields for room list consumers (billing UI).
 * @param {Object|null} hotel
 * @returns {Object|null}
 */
const formatHotelGstSummary = (hotel) => {
  if (!hotel) return null;
  return {
    id: hotel.id,
    name: hotel.name,
    gst_number: hotel.gst_number || '',
    pan_number: hotel.pan_number || '',
    gst_enabled: Boolean(hotel.settings?.gst_enabled),
    tax_percentage: Number(hotel.settings?.tax_percentage) || 18,
    currency: hotel.settings?.currency || 'INR',
  };
};

const getRooms = async (query = {}, reqUser = null) => {
  const filters = {};

  if (reqUser && reqUser.hotel_id) {
    filters.hotel_id = Number(reqUser.hotel_id);
  } else if (query.hotel_id) {
    filters.hotel_id = Number(query.hotel_id);
  }
  if (query.floor !== undefined && query.floor !== '') filters.floor = Number(query.floor);
  if (query.room_type_id) filters.room_type_id = Number(query.room_type_id);
  if (query.status) filters.status = String(query.status).trim();
  if (query.is_active !== undefined && query.is_active !== '') filters.is_active = query.is_active;
  if (query.search || query.room_number) filters.search = query.search || query.room_number;

  const pagination = {
    page: Number(query.page) || 1,
    limit: Number(query.limit) || 10,
  };

  const sorting = {
    sort_by: query.sort_by,
    sort_order: query.sort_order,
  };

  const result = await roomModel.findRooms(filters, pagination, sorting);

  const hotelId = filters.hotel_id
    || (result.rooms[0] ? Number(result.rooms[0].hotel_id) : null);
  if (hotelId) {
    const hotel = await hotelModel.findHotelById(hotelId);
    result.hotel = formatHotelGstSummary(hotel);
  } else {
    result.hotel = null;
  }

  return result;
};

/**
 * Get a single physical room by ID
 * @param {number|string} id
 * @param {Object} [reqUser=null]
 * @returns {Promise<Object>}
 */
const getRoomById = async (id, reqUser = null) => {
  const room = await roomModel.findRoomById(id);
  if (!room) {
    throw new AppError('Physical room not found.', HTTP_STATUS.NOT_FOUND);
  }
  if (reqUser && reqUser.hotel_id) {
    if (Number(room.hotel_id) !== Number(reqUser.hotel_id)) {
      throw new AppError(
        'Access denied. You do not have permission to view rooms belonging to another hotel.',
        HTTP_STATUS.FORBIDDEN
      );
    }
  }
  return room;
};

/**
 * Update an existing physical room
 * @param {number|string} id
 * @param {Object} body
 * @param {Array<Object>} [files=[]]
 * @param {Object} [reqUser=null]
 * @returns {Promise<{ id: number }>} Id of the affected record
 */
const updateRoom = async (id, body, files = [], reqUser = null) => {
  const existing = await roomModel.findRoomById(id);
  if (!existing) {
    throw new AppError('Physical room not found.', HTTP_STATUS.NOT_FOUND);
  }

  const hotelId = resolveHotelId(reqUser);
  if (Number(existing.hotel_id) !== hotelId) {
    throw new AppError(
      'Access denied. You do not have permission to modify rooms belonging to another hotel.',
      HTTP_STATUS.FORBIDDEN
    );
  }

  const targetRoomTypeId = body.room_type_id !== undefined ? Number(body.room_type_id) : existing.room_type_id;
  const targetFloor = body.floor !== undefined ? Number(body.floor) : existing.floor;
  const targetRoomNumber =
    body.room_number !== undefined ? String(body.room_number).trim() : existing.room_number;

  // 1. Room category must belong to the token hotel. Body hotel_id is ignored.
  if (body.room_type_id !== undefined) {
    const verifyResult = await roomModel.verifyHotelAndRoomType(hotelId, targetRoomTypeId);
    if (!verifyResult.valid) {
      throw new AppError(verifyResult.error, HTTP_STATUS.BAD_REQUEST);
    }
  }

  // 2. Unique per hotel and floor. Exclude this room so it can keep its number.
  // Soft-deleted rooms do not count.
  const duplicate = await roomModel.findRoomByHotelFloorAndNumber(
    hotelId,
    targetFloor,
    targetRoomNumber,
    { excludeId: id }
  );
  if (duplicate) {
    throw new AppError(
      `Room number '${targetRoomNumber}' already exists on floor ${targetFloor} for this hotel.`,
      HTTP_STATUS.CONFLICT
    );
  }

  // 3. Save any new images under uploads/rooms
  const imageFiles = extractImageFiles(files);
  let newImageRecords = [];
  if (imageFiles.length > 0) {
    try {
      newImageRecords = await uploadService.uploadFiles(imageFiles, 'rooms');
    } catch (s3Error) {
      throw new AppError(
        `Failed to upload room images: ${s3Error.message}`,
        HTTP_STATUS.INTERNAL_SERVER_ERROR
      );
    }
  }

  // 4. Build updates payload
  const updates = {};
  if (body.room_type_id !== undefined) updates.room_type_id = targetRoomTypeId;
  if (body.room_number !== undefined) updates.room_number = targetRoomNumber;
  if (body.floor !== undefined) updates.floor = targetFloor;
  if (body.beds !== undefined && body.beds !== '') {
    updates.beds = parseRoomBeds(body.beds);
  }
  if (body.custom_price_per_night !== undefined) {
    updates.custom_price_per_night =
      body.custom_price_per_night !== '' && body.custom_price_per_night !== null
        ? Number(body.custom_price_per_night)
        : null;
  }
  if (body.notes !== undefined) updates.notes = String(body.notes).trim();
  if (body.key_code !== undefined) {
    updates.key_code = body.key_code ? String(body.key_code).trim() : null;
  }
  if (body.amenities !== undefined) {
    if (Array.isArray(body.amenities)) {
      updates.amenities = body.amenities;
    } else if (typeof body.amenities === 'string') {
      try {
        updates.amenities = JSON.parse(body.amenities);
      } catch (_) {
        updates.amenities = body.amenities.split(',').map((s) => s.trim()).filter(Boolean);
      }
    }
  }
  if (body.cleaning_started_at !== undefined) {
    updates.cleaning_started_at = body.cleaning_started_at ? new Date(body.cleaning_started_at) : null;
  }
  if (body.cleaning_duration_minutes !== undefined) {
    updates.cleaning_duration_minutes = Number(body.cleaning_duration_minutes);
  }
  if (body.is_active !== undefined) {
    updates.is_active = body.is_active === true || body.is_active === 'true' || body.is_active === 1 || body.is_active === '1';
  }

  await roomModel.updateRoom(id, updates, newImageRecords);

  await auditService.record({
    actor: reqUser,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: AUDIT_ENTITIES.ROOM,
    entityId: existing.id,
    hotelId,
    description: `Room ${existing.room_number} updated.`,
    changes: auditService.diffChanges(existing, updates),
  });

  return { id: existing.id };
};

/**
 * Update only the room status.
 * hotel_id comes from the authenticated user token. Price, number, and other fields are not changed.
 * @param {number|string} id
 * @param {Object} body - { status }
 * @param {Object} [reqUser=null]
 * @returns {Promise<{ id: number }>} Id of the affected record
 */
const updateRoomStatus = async (id, body = {}, reqUser = null) => {
  const hotelId = resolveHotelId(reqUser);

  const existing = await roomModel.findRoomById(id);
  if (!existing) {
    throw new AppError('Physical room not found.', HTTP_STATUS.NOT_FOUND);
  }

  if (Number(existing.hotel_id) !== hotelId) {
    throw new AppError(
      'Access denied. You do not have permission to modify rooms belonging to another hotel.',
      HTTP_STATUS.FORBIDDEN
    );
  }

  const status = body.status ? String(body.status).trim().toUpperCase() : '';
  if (!ROOM_STATUSES.includes(status)) {
    throw new AppError(
      `Status must be one of: ${ROOM_STATUSES.join(', ')}.`,
      HTTP_STATUS.BAD_REQUEST,
      [{ field: 'status', message: `Status must be one of: ${ROOM_STATUSES.join(', ')}.` }]
    );
  }

  // Setting CLEANING by hand starts the same cleaning timer that checkout starts.
  const updates = status === 'CLEANING' ? { status, cleaning_started_at: new Date() } : { status };
  await roomModel.updateRoom(id, updates);

  await auditService.record({
    actor: reqUser,
    action: AUDIT_ACTIONS.STATUS_CHANGE,
    entityType: AUDIT_ENTITIES.ROOM,
    entityId: existing.id,
    hotelId,
    description: `Room ${existing.room_number} status changed to ${status}.`,
    changes: auditService.diffChanges(existing, { status }),
  });

  return { id: existing.id };
};

/**
 * Make rooms AVAILABLE once their cleaning time has passed.
 * Rooms without a cleaning start time are left alone.
 * @param {Date} [now]
 * @returns {Promise<number>} Number of rooms released
 */
const releaseCleanedRooms = async (now = new Date()) => {
  const rooms = await roomModel.findCleaningRooms();
  let released = 0;

  for (const room of rooms) {
    const minutes = Number(room.cleaning_duration_minutes) || CLEANING_DURATION_MINUTES;
    const readyAt = new Date(room.cleaning_started_at).getTime() + minutes * 60 * 1000;
    if (readyAt > now.getTime()) continue;

    await roomModel.updateRoom(room.id, { status: 'AVAILABLE', cleaning_started_at: null });
    released += 1;
  }

  return released;
};

/**
 * Soft delete a physical room
 * @param {number|string} id
 * @param {Object} [reqUser=null]
 * @returns {Promise<{ id: number }>} Id of the affected record
 */
const deleteRoom = async (id, reqUser = null) => {
  const existing = await roomModel.findRoomById(id);
  if (!existing) {
    throw new AppError('Physical room not found.', HTTP_STATUS.NOT_FOUND);
  }

  const hotelId = resolveHotelId(reqUser);
  if (Number(existing.hotel_id) !== hotelId) {
    throw new AppError(
      'Access denied. You do not have permission to delete rooms belonging to another hotel.',
      HTTP_STATUS.FORBIDDEN
    );
  }

  // Only a free room can be deleted. A room in use must be freed first.
  if (existing.status !== 'AVAILABLE') {
    const message = `Only an AVAILABLE room can be deleted. This room is ${existing.status}.`;
    throw new AppError(message, HTTP_STATUS.BAD_REQUEST, [{ field: 'id', message }]);
  }

  await roomModel.softDeleteRoom(id);

  await auditService.record({
    actor: reqUser,
    action: AUDIT_ACTIONS.DELETE,
    entityType: AUDIT_ENTITIES.ROOM,
    entityId: existing.id,
    hotelId,
    description: `Room ${existing.room_number} deleted.`,
  });

  return { id: existing.id };
};

const pad2 = (n) => String(n).padStart(2, '0');
const toYmd = (date) =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
const parseYmd = (ymd) => {
  const [y, m, d] = String(ymd || '').slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
};
const enumerateDates = (startYmd, endYmd) => {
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

const resolveRoomPriceScopeRange = (scope, startDate, year, month) => {
  const start = parseYmd(startDate);
  if (!start) {
    throw new AppError('start_date must be a valid YYYY-MM-DD date.', HTTP_STATUS.BAD_REQUEST, [
      { field: 'start_date', message: 'start_date must be a valid YYYY-MM-DD date.' },
    ]);
  }
  const y = Number(year) || start.getFullYear();
  const m = Number(month) || start.getMonth() + 1;
  const monthStart = `${y}-${pad2(m)}-01`;
  const monthEnd = toYmd(new Date(y, m, 0));
  const startYmd = toYmd(start);
  const normalized = String(scope || 'DATE').toUpperCase();

  if (normalized === 'MONTH') {
    return { startDate: monthStart, endDate: monthEnd, scope: 'MONTH' };
  }
  if (normalized === 'FUTURE') {
    if (startYmd > monthEnd) {
      throw new AppError('start_date is outside the selected month.', HTTP_STATUS.BAD_REQUEST);
    }
    const from = startYmd < monthStart ? monthStart : startYmd;
    return { startDate: from, endDate: monthEnd, scope: 'FUTURE' };
  }
  return { startDate: startYmd, endDate: startYmd, scope: 'DATE' };
};

const assertRoomHotelAccess = async (id, reqUser) => {
  const room = await roomModel.findRoomById(id);
  if (!room) {
    throw new AppError('Physical room not found.', HTTP_STATUS.NOT_FOUND);
  }
  const hotelId = resolveHotelId(reqUser);
  if (Number(room.hotel_id) !== hotelId) {
    throw new AppError(
      'Access denied. You do not have permission to manage prices for another hotel.',
      HTTP_STATUS.FORBIDDEN
    );
  }
  return { room, hotelId };
};

/**
 * GET /api/v1/rooms/prices?room_ids=&start_date=&end_date=
 * Applicable nightly prices for one or more rooms across a date range (inclusive).
 */
const getRoomPrices = async (query = {}, reqUser = null) => {
  const hotelId = resolveHotelId(reqUser);
  const roomIds = String(query.room_ids || query.room_id || '')
    .split(',')
    .map((id) => Number(String(id).trim()))
    .filter((id) => Number.isInteger(id) && id > 0);

  if (!roomIds.length) {
    throw new AppError('room_ids is required.', HTTP_STATUS.BAD_REQUEST, [
      { field: 'room_ids', message: 'Provide one or more room IDs.' },
    ]);
  }

  const startDate = query.start_date || query.date;
  const endDate = query.end_date || query.start_date || query.date;
  if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(startDate))) {
    throw new AppError('start_date must be YYYY-MM-DD.', HTTP_STATUS.BAD_REQUEST, [
      { field: 'start_date', message: 'start_date must be YYYY-MM-DD.' },
    ]);
  }
  if (!endDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(endDate))) {
    throw new AppError('end_date must be YYYY-MM-DD.', HTTP_STATUS.BAD_REQUEST, [
      { field: 'end_date', message: 'end_date must be YYYY-MM-DD.' },
    ]);
  }

  const pricingService = require('./pricingService');
  return pricingService.getApplicableRoomPrices({
    roomIds,
    startDate,
    endDate,
    exclusiveEnd: false,
    hotelId,
  });
};

/**
 * PUT /api/v1/rooms/:id/prices
 * Upsert date-wise price for one room. Never changes rooms.custom_price_per_night.
 */
const updateRoomPrices = async (id, body = {}, reqUser = null) => {
  const { room, hotelId } = await assertRoomHotelAccess(id, reqUser);
  const price = Number(body.price);
  if (Number.isNaN(price) || price < 0) {
    throw new AppError('price must be a number greater than or equal to 0.', HTTP_STATUS.BAD_REQUEST, [
      { field: 'price', message: 'price must be a number greater than or equal to 0.' },
    ]);
  }

  const range = resolveRoomPriceScopeRange(
    body.scope,
    body.start_date || body.date,
    body.year,
    body.month
  );
  const dates = enumerateDates(range.startDate, range.endDate);
  const roomDailyPriceModel = require('../models/roomDailyPriceModel');
  const updated = await roomDailyPriceModel.upsertMany(
    hotelId,
    room.id,
    dates.map((date) => ({ date, price }))
  );

  await auditService.record({
    actor: reqUser,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: AUDIT_ENTITIES.ROOM,
    entityId: room.id,
    hotelId,
    description: `Room ${room.room_number} date prices updated (${range.scope}).`,
  });

  return {
    room_id: room.id,
    scope: range.scope,
    start_date: range.startDate,
    end_date: range.endDate,
    price,
    updated_days: updated,
  };
};

/**
 * DELETE /api/v1/rooms/:id/prices
 * Remove date overrides so pricing falls back to default / category calendar.
 */
const resetRoomPrices = async (id, body = {}, reqUser = null) => {
  const { room, hotelId } = await assertRoomHotelAccess(id, reqUser);
  const range = resolveRoomPriceScopeRange(
    body.scope,
    body.start_date || body.date,
    body.year,
    body.month
  );
  const roomDailyPriceModel = require('../models/roomDailyPriceModel');
  const deleted = await roomDailyPriceModel.deleteInRange(room.id, range.startDate, range.endDate);

  await auditService.record({
    actor: reqUser,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: AUDIT_ENTITIES.ROOM,
    entityId: room.id,
    hotelId,
    description: `Room ${room.room_number} date prices reset (${range.scope}).`,
  });

  const pricingService = require('./pricingService');
  const [pricedRoom] = await pricingService.loadRoomsForPricing([room.id], hotelId);
  const defaultPrice = pricingService.defaultRoomPrice(pricedRoom || room);

  return {
    room_id: room.id,
    scope: range.scope,
    start_date: range.startDate,
    end_date: range.endDate,
    deleted_days: deleted,
    default_price: defaultPrice,
  };
};

module.exports = {
  createRoom,
  getRooms,
  getRoomById,
  updateRoom,
  updateRoomStatus,
  releaseCleanedRooms,
  deleteRoom,
  getRoomPrices,
  updateRoomPrices,
  resetRoomPrices,
};
