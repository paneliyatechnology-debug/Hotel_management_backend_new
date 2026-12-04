/**
 * Room Type (Category) Service.
 * Implements business logic for managing room categories, image storage under uploads,
 * uniqueness constraints, and physical room assignment deletion checks.
 */
const roomTypeModel = require('../models/roomTypeModel');
const uploadService = require('./uploadService');
const auditService = require('./auditService');
const { AppError } = require('../utils/response');
const { resolveHotelId } = require('../utils/hotelScope');
const { extractImageFiles } = require('../utils/files');
const { HTTP_STATUS, AUDIT_ACTIONS, AUDIT_ENTITIES } = require('../constants');
const { publishHotelEvent, publishRoomCategoryCounts, SOCKET_EVENTS } = require('../sockets/roomSocket');

/**
 * Active room categories for the authenticated user's hotel, one page at a time.
 * Query hotel_id is ignored. The status summary covers every category, not only this page.
 * @param {Object} [query={}]
 * @param {Object} [reqUser=null]
 * @returns {Promise<Object>}
 */
const getAllRoomTypes = async (query = {}, reqUser = null) => {
  const filters = { includeImages: false };
  if (reqUser && reqUser.hotel_id) {
    filters.hotel_id = Number(reqUser.hotel_id);
  }

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(query.limit) || 10));
  const offset = (page - 1) * limit;

  const categories = await roomTypeModel.findActiveRoomTypes(filters);
  const total = categories.length;
  const pageRows = categories.slice(offset, offset + limit);
  const imagesMap = await roomTypeModel.getImagesByRoomTypeIds(pageRows.map((row) => row.id));

  return {
    room_categories: pageRows.map((row) => ({
      ...row,
      images: imagesMap[row.id] || [],
    })),
    room_status_summary: roomTypeModel.summarizeRoomStatusCounts(categories),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit) || (total === 0 ? 0 : 1),
  };
};

/**
 * Get single room category by ID
 * @param {number|string} id
 * @param {Object} [reqUser=null]
 * @returns {Promise<Object>}
 */
const getRoomTypeById = async (id, reqUser = null) => {
  const roomType = await roomTypeModel.findRoomTypeById(id);
  if (!roomType) {
    throw new AppError('Room category not found.', HTTP_STATUS.NOT_FOUND);
  }
  if (reqUser && reqUser.hotel_id) {
    if (Number(roomType.hotel_id) !== Number(reqUser.hotel_id)) {
      throw new AppError(
        'Access denied. You do not have permission to view room categories belonging to another hotel.',
        HTTP_STATUS.FORBIDDEN
      );
    }
  }
  return roomType;
};

/**
 * Create a new room category with image upload and uniqueness check.
 * hotel_id comes from the authenticated user token. Body hotel_id is ignored.
 * @param {Object} body - { name, description }
 * @param {Array<Object>} [files=[]] - Uploaded image files
 * @param {Object} [reqUser=null]
 * @returns {Promise<{ id: number }>} Id of the affected record
 */
const createRoomType = async (body, files = [], reqUser = null) => {
  const hotelId = resolveHotelId(reqUser);

  const name = body.name ? body.name.trim() : '';
  if (!name) {
    throw new AppError('Room category name is required.', HTTP_STATUS.BAD_REQUEST, [
      { field: 'name', message: 'Room category name cannot be empty.' },
    ]);
  }

  // 1. Verify hotel exists
  const hotelExists = await roomTypeModel.hotelExists(hotelId);
  if (!hotelExists) {
    throw new AppError(`Hotel with ID ${hotelId} does not exist.`, HTTP_STATUS.NOT_FOUND);
  }

  // 2. Enforce unique category names per hotel
  const duplicate = await roomTypeModel.findRoomTypeByNameAndHotel(name, hotelId);
  if (duplicate) {
    throw new AppError(
      `Room category with name '${name}' already exists for this hotel.`,
      HTTP_STATUS.CONFLICT
    );
  }

  // 3. Save uploaded images under uploads/room-types
  const imageFiles = extractImageFiles(files);
  let imageRecords = [];
  if (imageFiles.length > 0) {
    try {
      imageRecords = await uploadService.uploadFiles(imageFiles, 'room-types');
    } catch (s3Error) {
      throw new AppError(
        `Failed to upload category images: ${s3Error.message}`,
        HTTP_STATUS.INTERNAL_SERVER_ERROR
      );
    }
  }

  const basePrice =
    body.base_price !== undefined && body.base_price !== null && body.base_price !== ''
      ? Number(body.base_price)
      : 0;
  if (Number.isNaN(basePrice) || basePrice < 0) {
    throw new AppError('base_price must be a number greater than or equal to 0.', HTTP_STATUS.BAD_REQUEST, [
      { field: 'base_price', message: 'base_price must be a number greater than or equal to 0.' },
    ]);
  }

  // 4. Create database record and relational image entries
  const newRoomType = await roomTypeModel.createRoomType(
    {
      hotel_id: hotelId,
      name,
      description: body.description ? String(body.description).trim() : '',
      base_price: basePrice,
    },
    imageRecords
  );

  await auditService.record({
    actor: reqUser,
    action: AUDIT_ACTIONS.CREATE,
    entityType: AUDIT_ENTITIES.ROOM_TYPE,
    entityId: newRoomType.id,
    hotelId,
    description: `Room category '${name}' created.`,
  });

  publishHotelEvent(hotelId, SOCKET_EVENTS.ROOM_TYPE_CREATED, {
    id: newRoomType.id,
    name,
    base_price: newRoomType.base_price,
  });
  publishRoomCategoryCounts(hotelId);
  return { id: newRoomType.id };
};

/**
 * Update an existing room category with validation and optional new images
 * @param {number|string} id
 * @param {Object} body
 * @param {Array<Object>} [files=[]]
 * @param {Object} [reqUser=null]
 * @returns {Promise<{ id: number }>} Id of the affected record
 */
const updateRoomType = async (id, body, files = [], reqUser = null) => {
  const existing = await roomTypeModel.findRoomTypeById(id);
  if (!existing) {
    throw new AppError('Room category not found.', HTTP_STATUS.NOT_FOUND);
  }

  const hotelId = resolveHotelId(reqUser);
  if (Number(existing.hotel_id) !== hotelId) {
    throw new AppError(
      'Access denied. You do not have permission to modify room categories belonging to another hotel.',
      HTTP_STATUS.FORBIDDEN
    );
  }

  const updates = {};

  if (body.name !== undefined) {
    const newName = body.name.trim();
    if (!newName) {
      throw new AppError('Room category name cannot be empty.', HTTP_STATUS.BAD_REQUEST, [
        { field: 'name', message: 'Room category name cannot be empty.' },
      ]);
    }

    // Same hotel only. Soft-deleted categories are ignored. This record is excluded.
    const duplicate = await roomTypeModel.findRoomTypeByNameAndHotel(newName, hotelId, {
      excludeId: id,
    });
    if (duplicate) {
      throw new AppError(
        `Room category with name '${newName}' already exists for this hotel.`,
        HTTP_STATUS.CONFLICT
      );
    }
    updates.name = newName;
  }

  if (body.description !== undefined) {
    updates.description = String(body.description).trim();
  }

  if (body.base_price !== undefined && body.base_price !== null && body.base_price !== '') {
    const basePrice = Number(body.base_price);
    if (Number.isNaN(basePrice) || basePrice < 0) {
      throw new AppError('base_price must be a number greater than or equal to 0.', HTTP_STATUS.BAD_REQUEST, [
        { field: 'base_price', message: 'base_price must be a number greater than or equal to 0.' },
      ]);
    }
    updates.base_price = basePrice;
  }

  // Save any new images under uploads/room-types
  const imageFiles = extractImageFiles(files);
  let newImageRecords = [];
  if (imageFiles.length > 0) {
    try {
      newImageRecords = await uploadService.uploadFiles(imageFiles, 'room-types');
    } catch (s3Error) {
      throw new AppError(
        `Failed to upload category images: ${s3Error.message}`,
        HTTP_STATUS.INTERNAL_SERVER_ERROR
      );
    }
  }

  await roomTypeModel.updateRoomType(id, updates, newImageRecords);

  await auditService.record({
    actor: reqUser,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: AUDIT_ENTITIES.ROOM_TYPE,
    entityId: existing.id,
    hotelId,
    description: `Room category '${existing.name}' updated.`,
    changes: auditService.diffChanges(existing, updates),
  });

  publishHotelEvent(hotelId, SOCKET_EVENTS.ROOM_TYPE_UPDATED, {
    id: existing.id,
    name: updates.name || existing.name,
    base_price: updates.base_price !== undefined ? updates.base_price : existing.base_price,
  });
  publishRoomCategoryCounts(hotelId);
  return { id: existing.id };
};

/**
 * Safely delete a category only if no physical rooms are assigned to it
 * @param {number|string} id
 * @param {Object} [reqUser=null]
 * @returns {Promise<{ id: number }>} Id of the affected record
 */
const deleteRoomType = async (id, reqUser = null) => {
  const existing = await roomTypeModel.findRoomTypeById(id);
  if (!existing) {
    throw new AppError('Room category not found.', HTTP_STATUS.NOT_FOUND);
  }

  const hotelId = resolveHotelId(reqUser);
  if (Number(existing.hotel_id) !== hotelId) {
    throw new AppError(
      'Access denied. You do not have permission to delete room categories belonging to another hotel.',
      HTTP_STATUS.FORBIDDEN
    );
  }

  // Safely check if physical rooms are assigned to it
  const assignedRoomsCount = await roomTypeModel.countAssignedRooms(id);
  if (assignedRoomsCount > 0) {
    throw new AppError(
      `Cannot delete room category. There are ${assignedRoomsCount} physical room(s) assigned to this category. Please reassign or delete the physical rooms first.`,
      HTTP_STATUS.BAD_REQUEST
    );
  }

  await roomTypeModel.softDeleteRoomType(id);

  await auditService.record({
    actor: reqUser,
    action: AUDIT_ACTIONS.DELETE,
    entityType: AUDIT_ENTITIES.ROOM_TYPE,
    entityId: existing.id,
    hotelId,
    description: `Room category '${existing.name}' deleted.`,
  });

  publishHotelEvent(hotelId, SOCKET_EVENTS.ROOM_TYPE_DELETED, {
    id: existing.id,
    name: existing.name,
  });
  publishRoomCategoryCounts(hotelId);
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

const resolvePriceScopeRange = (scope, startDate, year, month) => {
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
    // From selected date through the end of the calendar month in view.
    if (startYmd > monthEnd) {
      throw new AppError('start_date is outside the selected month.', HTTP_STATUS.BAD_REQUEST);
    }
    const from = startYmd < monthStart ? monthStart : startYmd;
    return { startDate: from, endDate: monthEnd, scope: 'FUTURE' };
  }
  return { startDate: startYmd, endDate: startYmd, scope: 'DATE' };
};

const assertRoomTypeAccess = async (id, reqUser) => {
  const roomType = await roomTypeModel.findRoomTypeById(id);
  if (!roomType) {
    throw new AppError('Room category not found.', HTTP_STATUS.NOT_FOUND);
  }
  const hotelId = resolveHotelId(reqUser);
  if (Number(roomType.hotel_id) !== hotelId) {
    throw new AppError(
      'Access denied. You do not have permission to manage prices for another hotel.',
      HTTP_STATUS.FORBIDDEN
    );
  }
  return { roomType, hotelId };
};

/**
 * GET /api/v1/room-types/:id/prices?year=&month=
 * Month grid of effective nightly prices (base + daily overrides).
 */
const getRoomTypePrices = async (id, query = {}, reqUser = null) => {
  const { roomType } = await assertRoomTypeAccess(id, reqUser);
  const now = new Date();
  const year = Number(query.year) || now.getFullYear();
  const month = Number(query.month) || now.getMonth() + 1;
  if (year < 2000 || year > 2100 || month < 1 || month > 12) {
    throw new AppError('Invalid year or month.', HTTP_STATUS.BAD_REQUEST);
  }

  const startDate = `${year}-${pad2(month)}-01`;
  const endDate = toYmd(new Date(year, month, 0));
  const overrides = await roomTypeModel.findDailyPricesInRange(roomType.id, startDate, endDate);
  const overrideMap = {};
  overrides.forEach((row) => {
    overrideMap[row.price_date] = row;
  });

  // Prefer category base_price; if unset, fall back to typical room custom price for this type.
  let basePrice = Number(roomType.base_price) || 0;
  if (basePrice <= 0) {
    const db = require('../database/knex');
    const roomRow = await db('rooms')
      .where({ room_type_id: roomType.id, hotel_id: roomType.hotel_id })
      .whereNull('deleted_at')
      .whereNotNull('custom_price_per_night')
      .where('custom_price_per_night', '>', 0)
      .avg({ avg_price: 'custom_price_per_night' })
      .first();
    basePrice = Number(roomRow?.avg_price) || 0;
  }

  const days = enumerateDates(startDate, endDate).map((date) => {
    const override = overrideMap[date];
    return {
      date,
      price: override ? Number(override.price) : basePrice,
      base_price: basePrice,
      source: override ? 'OVERRIDE' : 'BASE',
      is_override: Boolean(override),
      rule_id: override ? override.id : null,
    };
  });

  return {
    room_type_id: roomType.id,
    room_type_name: roomType.name,
    base_price: basePrice,
    year,
    month,
    start_date: startDate,
    end_date: endDate,
    days,
  };
};

/**
 * PUT /api/v1/room-types/:id/prices
 * Body: { start_date, scope: DATE|FUTURE|MONTH, price, year?, month? }
 */
const updateRoomTypePrices = async (id, body = {}, reqUser = null) => {
  const { roomType, hotelId } = await assertRoomTypeAccess(id, reqUser);
  const price = Number(body.price);
  if (Number.isNaN(price) || price < 0) {
    throw new AppError('price must be a number greater than or equal to 0.', HTTP_STATUS.BAD_REQUEST, [
      { field: 'price', message: 'price must be a number greater than or equal to 0.' },
    ]);
  }

  const range = resolvePriceScopeRange(
    body.scope,
    body.start_date || body.date,
    body.year,
    body.month
  );
  const dates = enumerateDates(range.startDate, range.endDate);
  const entries = dates.map((date) => ({ date, price }));
  const updated = await roomTypeModel.upsertDailyPrices(hotelId, roomType.id, entries);

  // Also write per-room date rows so room_id-based pricing stays in sync with the calendar.
  const db = require('../database/knex');
  const roomDailyPriceModel = require('../models/roomDailyPriceModel');
  const rooms = await db('rooms')
    .where({ room_type_id: roomType.id, hotel_id: hotelId })
    .whereNull('deleted_at')
    .select('id');
  await Promise.all(
    rooms.map((room) => roomDailyPriceModel.upsertMany(hotelId, room.id, entries))
  );

  await auditService.record({
    actor: reqUser,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: AUDIT_ENTITIES.ROOM_TYPE,
    entityId: roomType.id,
    hotelId,
    description: `Room category '${roomType.name}' prices updated (${range.scope}).`,
  });

  const result = {
    room_type_id: roomType.id,
    scope: range.scope,
    start_date: range.startDate,
    end_date: range.endDate,
    price,
    updated_days: updated,
    rooms_updated: rooms.length,
  };
  publishHotelEvent(hotelId, SOCKET_EVENTS.ROOM_PRICE_UPDATED, result);
  publishHotelEvent(hotelId, SOCKET_EVENTS.CALENDAR_UPDATED, {
    room_type_id: roomType.id,
    scope: range.scope,
  });
  return result;
};

/**
 * DELETE /api/v1/room-types/:id/prices
 * Reset overrides for DATE / FUTURE / MONTH back to base_price.
 */
const resetRoomTypePrices = async (id, body = {}, reqUser = null) => {
  const { roomType, hotelId } = await assertRoomTypeAccess(id, reqUser);
  const range = resolvePriceScopeRange(
    body.scope,
    body.start_date || body.date,
    body.year,
    body.month
  );
  const deleted = await roomTypeModel.deleteDailyPricesInRange(
    roomType.id,
    range.startDate,
    range.endDate
  );

  const db = require('../database/knex');
  const roomDailyPriceModel = require('../models/roomDailyPriceModel');
  const rooms = await db('rooms')
    .where({ room_type_id: roomType.id, hotel_id: hotelId })
    .whereNull('deleted_at')
    .select('id');
  await Promise.all(
    rooms.map((room) =>
      roomDailyPriceModel.deleteInRange(room.id, range.startDate, range.endDate)
    )
  );

  await auditService.record({
    actor: reqUser,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: AUDIT_ENTITIES.ROOM_TYPE,
    entityId: roomType.id,
    hotelId,
    description: `Room category '${roomType.name}' prices reset (${range.scope}).`,
  });

  const result = {
    room_type_id: roomType.id,
    scope: range.scope,
    start_date: range.startDate,
    end_date: range.endDate,
    deleted_days: deleted,
    rooms_reset: rooms.length,
    base_price: Number(roomType.base_price) || 0,
  };
  publishHotelEvent(hotelId, SOCKET_EVENTS.ROOM_PRICE_UPDATED, result);
  publishHotelEvent(hotelId, SOCKET_EVENTS.CALENDAR_UPDATED, {
    room_type_id: roomType.id,
    scope: range.scope,
  });
  return result;
};

module.exports = {
  getAllRoomTypes,
  getRoomTypeById,
  createRoomType,
  updateRoomType,
  deleteRoomType,
  getRoomTypePrices,
  updateRoomTypePrices,
  resetRoomTypePrices,
};
